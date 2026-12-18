//! Persist device memory decisions across restarts and queue requests on the signed link.
//! Flow: local owner step-up, scoped policy or pending request, Admin receipt, apply approved lines.
//! Works with: memguard.rs, devices.rs and web/server/lib/oversight.mjs.
use crate::*;
use serde_json::{json, Value};
/// Check whether even a damaged pairing needs managed recovery.
pub fn paired(app: &tauri::AppHandle) -> bool {
    data_dir(app).map(|dir| dir.join(link::FILE).exists()).unwrap_or(true)
}
/// Restore the approved lines only on the exact origin and device.
pub fn load(app: &tauri::AppHandle) {
    let Ok(file) = settings_file(app) else { return };
    let st = place::read(&file);
    if paired(app) {
        let cfg = data_dir(app).ok().and_then(|dir| link::read(&dir));
        memguard::configure(
            st.managed_memory
                .filter(|(o, d, _)| cfg.as_ref().is_some_and(|c| &c.origin == o && &c.device == d))
                .map(|t| t.2)
                .unwrap_or([80, 85, 90, 95]),
        );
        memguard::set_on(true);
    } else {
        memguard::configure(st.local_memory.unwrap_or([80, 85, 90, 95]));
        memguard::set_on(st.mem_guard != Some(false));
    }
}
/// Only an unpaired owner may change limits directly.
pub fn request(app: &tauri::AppHandle, lines: [u8; 4]) -> Result<(), String> {
    if !memguard::valid(lines) {
        return Err("Use four increasing percentages from 30 to 97.".into());
    }
    let file = settings_file(app)?;
    let mut st = place::read(&file);
    if paired(app) {
        let cfg = link::read(&data_dir(app)?).ok_or("Recover the Admin pairing first.")?;
        if st
            .memory_request
            .as_ref()
            .is_some_and(|(o, d, _, _)| o == &cfg.origin && d == &cfg.device)
        {
            return Err("A request already awaits sync.".into());
        }
        let mut id = [0; 16];
        getrandom::fill(&mut id).map_err(|_| "Cannot identify this request.")?;
        st.memory_request = Some((cfg.origin, cfg.device, hex::encode(id), lines));
    } else {
        st.local_memory = Some(lines);
    }
    place::write(&file, &st)?;
    load(app);
    Ok(())
}
/// Report pressure and requested lines only, with no process or account details.
pub fn report(app: &tauri::AppHandle, cfg: &link::Cfg) -> Value {
    let request = settings_file(app)
        .ok()
        .and_then(|f| place::read(&f).memory_request)
        .filter(|(o, d, _, _)| o == &cfg.origin && d == &cfg.device)
        .map(|(_, _, id, lines)| json!({"id":id,"lines":lines}));
    let (on, held, share) = memguard::pressure();
    json!({"request":request,"lines":memguard::limits(),"on":on,"held":held,"share":share})
}
/// Store only valid responses for the still-current pairing.
pub fn receive(app: &tauri::AppHandle, cfg: &link::Cfg, reply: &Value) {
    let Ok(lines) = serde_json::from_value::<[u8; 4]>(reply["lines"].clone()) else {
        return;
    };
    if !memguard::valid(lines)
        || !data_dir(app)
            .ok()
            .and_then(|dir| link::read(&dir))
            .is_some_and(|c| c.origin == cfg.origin && c.device == cfg.device)
    {
        return;
    }
    let Ok(file) = settings_file(app) else { return };
    let mut st = place::read(&file);
    let new = Some((cfg.origin.clone(), cfg.device.clone(), lines));
    let ack = st
        .memory_request
        .as_ref()
        .is_some_and(|(o, d, id, _)| o == &cfg.origin && d == &cfg.device && reply["ack"] == *id);
    if st.managed_memory != new || ack {
        st.managed_memory = new;
        if ack {
            st.memory_request = None;
        }
        if place::write(&file, &st).is_err() {
            return;
        }
    }
    memguard::configure(lines);
    if !memguard::is_on() {
        memguard::set_on(true);
    }
}
