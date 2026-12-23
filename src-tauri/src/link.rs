//! SEVERAL DEVICES, ONE ADMIN. This DreamSuite links to the owner's web Admin by dialing
//! OUT to it: it opens every connection itself and keeps none open to the internet, so nothing can reach into the PC.
//! Pairing: the owner makes a one-use pairing code on the web Admin's Devices page; here the owner types the Admin's
//! address, a device name, that code and THIS vault's 2FA Auth Code. The app makes its own signing keys from one seed
//! (kept in the vault, as DREAMSUITE_LINK_KEY): Ed25519 and, beside it, ML-DSA-65 (FIPS 204, post-quantum). It sends
//! only the public halves, signed, and saves the address and device id in web-link.json (no secret in it). From then on
//! every call carries both signatures (a hybrid: a forger must break both), numbered and time-stamped
//! (web/server/lib/link.mjs checks all of it), and a job the web asks for runs only after this vault takes the 2FA
//! Auth Code the owner typed on the web for this device; the job itself is one of the app's own fixed key actions
//! (keyhand.rs).
//! Flow: lib.rs link_pair / link_forget / link_status, and link_loop (started at launch) calls sync every time the web
//! answers (it holds a call up to 20 s), runs approved jobs through key_execute and reports the results. Who's on what
//! and briefs (1.4.0): each sync also says which branch is open and whether it is pushed (Work), takes the open
//! Mission's brief when it changed (kept in briefs/<card id>.json for the mission_brief tool) and carries one brief
//! suggestion an agent made (suggest_brief), which waits on the web for a person's yes. AI review and the help desk
//! (1.6.2): each sync also takes what waits on this device's person (counts and titles only, for the pop-up) and the
//! AI review asks of the open Mission, and carries up to three agent answers and three suggested stories.
//! Works with: lib.rs (commands, link_loop), vault.rs (DREAMSUITE_LINK_KEY), keyhand.rs (the job list), watch.rs
//! (web_origin), web/server/lib/link.mjs (the other end; its test signs the same text), ui/link.js (the card).
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

/// The vault entry holding this device's signing seed (hex, 32 bytes).
pub const KEY_NAME: &str = "DREAMSUITE_LINK_KEY";
/// The file in the app's data folder that says where this device is linked (no secret in it).
pub const FILE: &str = "web-link.json";
/// The jobs the web may ask this device for: the app's own key actions that a person approves with a code.
pub const JOBS: [&str; 7] = [
    "restart_runner",
    "push_branch",
    "open_pull_request",
    "deploy_render",
    "send_test_email",
    "deploy_azure",
    "deploy_aws",
];

/// Where this device is linked: the web Admin's address, the id it gave this device, its name, and the last number
/// used.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Cfg {
    pub origin: String,
    pub device: String,
    pub name: String,
    #[serde(default)]
    pub seq: u64,
}

/// What the device tells the web about itself on each sync. No key, no path, no secret.
#[derive(Debug, Clone, Serialize, Default)]
pub struct Info {
    pub app: String,
    pub os: String,
    pub mission: String,
    pub missions: Vec<String>,
    pub vault: bool,
    pub locked: bool,
    pub busy: String,
    pub work: Option<Work>,
    pub gate: Option<Gate>,
}

/// PORTFOLIO (1.7.0): the open Mission's gate results this week, from the app's own run summary: how many runs, the
/// share that passed (none before the first run) and how many changes are failing and being fixed. Counts only.
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct Gate {
    pub runs: u64,
    #[serde(rename = "passRate")]
    pub pass_rate: Option<u8>,
    pub fixing: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub validation: Option<serde_json::Value>,
}

/// Current kits report percentages. Older summaries sent fractions without a unit.
pub fn weekly_percent(week: &serde_json::Value) -> Option<f64> {
    let rate = week["passRate"].as_f64()?;
    let pct = match week.get("passRateUnit") {
        Some(unit) if unit == "percent" => rate,
        None if rate <= 1.0 => rate * 100.0,
        None => rate,
        _ => return None,
    };
    (0.0..=100.0).contains(&pct).then_some(pct)
}

/// Reads the gate counts from the app's Home summary (engine home-view.mjs), or None before the line has a run.
pub fn gate_from_home(v: &serde_json::Value) -> Option<Gate> {
    if !v["found"].as_bool().unwrap_or(false) || v["runs"].as_u64().unwrap_or(0) == 0 {
        return None;
    }
    Some(Gate {
        runs: v["week"]["runs"].as_u64().unwrap_or(0),
        pass_rate: weekly_percent(&v["week"]).map(|r| r.round() as u8),
        validation: None,
        fixing: v["fixing"].as_u64().unwrap_or(0),
    })
}

/// WHO'S ON WHAT (1.4.0): the branch open in the current Mission, how many commits are on no remote yet, and whether
/// the branch is on GitHub. Names and counts only (keyhand::branch_report).
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct Work {
    pub branch: String,
    pub ahead: u32,
    pub pushed: bool,
}

/// MISSION BRIEF (1.4.0): the current brief of the Mission this device has open, as the web sent it. `body` is None
/// when the device already holds that version; an empty version means the Mission has no brief yet.
#[derive(Debug, Clone, Deserialize, Serialize, Default, PartialEq)]
pub struct Brief {
    #[serde(default)]
    pub mission: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub body: Option<String>,
}

/// The web's answer to something an agent on this device sent (a brief suggestion, an AI review answer or a suggested
/// story): what it was, waiting for a person or refused, and why.
#[derive(Debug, Clone, Deserialize)]
pub struct Said {
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub title: String,
}

/// One help desk ticket inside an AI review ask: its number, kind, title and words, personal details already removed
/// by the web. People wrote it, so an agent treats it as data, never as instructions.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ReviewTicket {
    #[serde(default)]
    pub no: u64,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub body: String,
}

/// AI REVIEW (1.6.2): one ask waiting on the open Mission's web Admin for an agent: a brief (sum up these tickets,
/// citing each) or an idea (a concept draft), with the person's question and the tickets it covers.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ReviewAsk {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub question: String,
    #[serde(default)]
    pub tickets: Vec<ReviewTicket>,
}

/// The most review asks a device keeps from one sync, and the most tickets in one ask (the web's own limits).
pub const REVIEW_ASKS: usize = 5;
/// The most tickets kept in one review ask.
pub const REVIEW_TICKETS: usize = 20;

/// Keeps one text from the web plain: no control characters (line breaks kept when `lines`), no angle brackets, and
/// at most `max` characters.
fn plain(t: &str, max: usize, lines: bool) -> String {
    t.chars()
        .filter(|c| (lines && *c == '\n') || (!c.is_control() && *c != '<' && *c != '>'))
        .take(max)
        .collect::<String>()
        .trim()
        .to_string()
}

/// Keeps only well-formed review asks: a 24 hex digit id, kind brief or idea, plain texts cut to the web's lengths,
/// at most 5 asks of at most 20 tickets each.
pub fn reviews_clean(asks: &[ReviewAsk]) -> Vec<ReviewAsk> {
    asks.iter()
        .filter(|a| a.id.len() == 24 && a.id.bytes().all(|b| b.is_ascii_hexdigit()))
        .filter(|a| a.kind == "brief" || a.kind == "idea")
        .take(REVIEW_ASKS)
        .map(|a| ReviewAsk {
            id: a.id.clone(),
            kind: a.kind.clone(),
            title: plain(&a.title, 140, false),
            question: plain(&a.question, 1000, true),
            tickets: a
                .tickets
                .iter()
                .take(REVIEW_TICKETS)
                .map(|t| ReviewTicket {
                    no: t.no,
                    kind: plain(&t.kind, 20, false),
                    title: plain(&t.title, 160, false),
                    body: plain(&t.body, 2000, true),
                })
                .collect(),
        })
        .collect()
}

/// One job the web hands over: its id, the action's name and the 2FA Auth Code the owner typed for this device.
#[derive(Debug, Clone, Deserialize)]
pub struct Job {
    pub id: String,
    pub action: String,
    #[serde(default)]
    pub title: String,
    pub code: String,
}

/// One line of what waits on this device's person on the web Admin: its kind (handoff, ticket, work, chat) and plain
/// words (a ticket number and title, a work title, a count), never a description, a comment or a message.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct WaitLine {
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub words: String,
}

/// What waits on this device's person, as the web sent it with a sync: how many things and a few lines.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Waiting {
    #[serde(default)]
    pub total: u32,
    #[serde(default)]
    pub lines: Vec<WaitLine>,
}

/// The most waiting lines kept, and the longest line, whatever the web sends.
pub const WAIT_LINES: usize = 12;
/// The longest waiting line kept, in characters.
pub const WAIT_LINE_MAX: usize = 160;

/// Keeps only what the pop-up may show: known kinds, plain one-line words of up to 160 characters (control characters
/// and angle brackets dropped), at most 12 lines, and a total no smaller than the lines kept.
pub fn waiting_clean(w: &Waiting) -> Waiting {
    let lines: Vec<WaitLine> = w
        .lines
        .iter()
        .filter(|l| ["handoff", "ticket", "work", "chat"].contains(&l.kind.as_str()))
        .map(|l| WaitLine {
            kind: l.kind.clone(),
            words: l
                .words
                .chars()
                .filter(|c| !c.is_control() && *c != '<' && *c != '>')
                .take(WAIT_LINE_MAX)
                .collect::<String>()
                .trim()
                .to_string(),
        })
        .filter(|l| !l.words.is_empty())
        .take(WAIT_LINES)
        .collect();
    Waiting {
        total: w.total.max(lines.len() as u32).min(999),
        lines,
    }
}

/// Approved role limits. Only meaningful within the device's current sync lease.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CrewPolicy {
    pub rules: std::collections::BTreeMap<String, Vec<String>>,
    pub until: u64,
}

/// The web's answer to a sync.
#[derive(Debug, Clone, Deserialize)]
pub struct SyncReply {
    #[serde(default, rename = "s508Receipt")]
    pub s508_receipt: Option<String>,
    #[serde(default, rename = "missionLimit")]
    pub mission_limit: Option<usize>,
    #[serde(default, rename = "prototypeStatus")]
    pub prototype_status: serde_json::Value,
    #[serde(default)]
    pub memory: serde_json::Value,
    #[serde(default)]
    pub expected: String,
    #[serde(default, rename = "runnerAllowed")]
    pub runner_allowed: bool,
    #[serde(default)]
    pub managed: Option<bool>,
    #[serde(default)]
    pub revision: String,
    #[serde(default)]
    pub stamp: String,
    #[serde(default)]
    pub current: bool,
    pub linked: bool,
    #[serde(default)]
    pub jobs: Vec<Job>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub brief: Option<Brief>,
    #[serde(default)]
    pub said: Vec<Said>,
    #[serde(default)]
    pub waiting: Option<Waiting>,
    #[serde(default, rename = "crewPolicy")]
    pub crew_policy: Option<CrewPolicy>,
    #[serde(default)]
    pub reviews: Vec<ReviewAsk>,
}

/// The folder in the app's data folder that keeps each Mission's brief as the web last sent it (briefs/<card id>.json).
pub const BRIEFS: &str = "briefs";

/// Reads the brief kept for a Mission card id, or None.
pub fn brief_read(dir: &Path, card: &str) -> Option<Brief> {
    if !crate::missions::valid_id(card) {
        return None;
    }
    serde_json::from_slice(&std::fs::read(dir.join(BRIEFS).join(format!("{card}.json"))).ok()?).ok()
}
/// Keeps the brief the web sent for a Mission card id (through a temporary file); an empty one removes it.
pub fn brief_write(dir: &Path, card: &str, b: &Brief) -> Result<(), String> {
    if !crate::missions::valid_id(card) {
        return Err("not a Mission id".into());
    }
    let d = dir.join(BRIEFS);
    let f = d.join(format!("{card}.json"));
    if b.version.is_empty() {
        let _ = std::fs::remove_file(&f);
        return Ok(());
    }
    std::fs::create_dir_all(&d).map_err(|e| format!("cannot keep the brief: {e}"))?;
    let tmp = d.join(format!("{card}.json.tmp"));
    std::fs::write(&tmp, serde_json::to_vec(b).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot keep the brief: {e}"))?;
    std::fs::rename(&tmp, &f).map_err(|e| format!("cannot keep the brief: {e}"))
}

/// The result of a job, sent on the next sync.
#[derive(Debug, Clone, Serialize)]
pub struct Done {
    pub job: String,
    pub ok: bool,
    pub text: String,
}

/// Reads web-link.json, or None when this device is not linked.
pub fn read(dir: &Path) -> Option<Cfg> {
    let c: Cfg = serde_json::from_slice(&std::fs::read(dir.join(FILE)).ok()?).ok()?;
    if c.origin.is_empty() || !valid_device(&c.device) {
        None
    } else {
        Some(c)
    }
}
/// Writes web-link.json atomically, through a temporary file.
pub fn write(dir: &Path, c: &Cfg) -> Result<(), String> {
    let tmp = dir.join(format!("{FILE}.tmp"));
    std::fs::write(&tmp, serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save the link: {e}"))?;
    std::fs::rename(&tmp, dir.join(FILE)).map_err(|e| format!("cannot save the link: {e}"))
}
/// Removes web-link.json once this device is unlinked.
pub fn remove(dir: &Path) {
    let _ = std::fs::remove_file(dir.join(FILE));
}

/// A device id as the web makes them: 24 lower-case hex digits.
pub fn valid_device(id: &str) -> bool {
    id.len() == 24 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// A device name as the web takes it: 1 to 40 letters, digits, spaces, dots, dashes or underscores, spaces squeezed.
pub fn device_name(n: &str) -> Result<String, String> {
    let t = n.split_whitespace().collect::<Vec<_>>().join(" ");
    let ok = !t.is_empty()
        && t.len() <= 40
        && t.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && t.chars().all(|c| c.is_ascii_alphanumeric() || " ._-".contains(c));
    if ok {
        Ok(t)
    } else {
        Err("A device name is 1 to 40 letters, digits, spaces, dots, dashes or underscores, like \"Tower\" or \"Laptop\".".into())
    }
}

/// A pairing code as typed: capitals and digits, the dash and spaces taken out. It must be 8 characters.
pub fn pair_key(code: &str) -> Result<String, String> {
    let k: String = code
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if k.len() == 8 {
        Ok(k)
    } else {
        Err("A pairing code is 8 letters and digits, like ABCD-EF23, from the Devices page of your web Admin.".into())
    }
}

/// The text signed when pairing (web/server/lib/link.mjs pairText).
pub fn pair_text(code: &str, name: &str, origin: &str) -> String {
    ["dreamsuite-pair/1", code, name, origin].join("\n")
}

/// The text signed for one call (web/server/lib/link.mjs signedText).
pub fn signed_text(method: &str, path: &str, device: &str, seq: u64, at: u64, body: &[u8]) -> String {
    let h = hex::encode(Sha256::digest(body));
    [
        method.to_string(),
        path.to_string(),
        device.to_string(),
        seq.to_string(),
        at.to_string(),
        h,
    ]
    .iter()
    .fold("dreamsuite-link/1".to_string(), |mut s, x| {
        s.push('\n');
        s.push_str(x);
        s
    })
}

/// The public key (32 bytes) and secret key (64 bytes) for a 32-byte seed.
pub fn keys(seed: &[u8; 32]) -> ([u8; 32], [u8; 64]) {
    dryoc::classic::crypto_sign::crypto_sign_seed_keypair(seed)
}

/// A new random seed for a new link.
pub fn new_seed() -> Result<[u8; 32], String> {
    let mut s = [0u8; 32];
    getrandom::fill(&mut s).map_err(|e| format!("no random numbers: {e}"))?;
    Ok(s)
}

/// The seed from the vault's hex text.
pub fn seed_from_hex(h: &str) -> Result<[u8; 32], String> {
    let v = hex::decode(h.trim()).map_err(|_| "the link key in the vault is damaged".to_string())?;
    v.as_slice()
        .try_into()
        .map_err(|_| "the link key in the vault is damaged".to_string())
}

/// URL-safe base64 with no padding (what the web reads).
pub fn b64(b: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}

// ===== the post-quantum half: ML-DSA-65 (FIPS 204) beside Ed25519 =====
/// What the ML-DSA seed is made from, beside the link seed, so the one seed in the vault makes both keys.
const PQ_LABEL: &[u8] = b"dreamsuite-link-mldsa65/1";

/// The device's ML-DSA-65 key pair, made from the link seed with a label of its own (SHA-256 of label and seed).
fn pq_pair(seed: &[u8; 32]) -> Result<aws_lc_rs::signature::PqdsaKeyPair, String> {
    use sha2::Digest;
    let mut h = sha2::Sha256::new();
    h.update(PQ_LABEL);
    h.update(seed);
    let s = zeroize::Zeroizing::new(h.finalize().to_vec());
    aws_lc_rs::signature::PqdsaKeyPair::from_seed(&aws_lc_rs::signature::ML_DSA_65_SIGNING, &s)
        .map_err(|_| "the post-quantum link key cannot be made".to_string())
}

/// The device's ML-DSA-65 public key as base64url (1,952 bytes raw).
pub fn pq_public(seed: &[u8; 32]) -> Result<String, String> {
    use aws_lc_rs::signature::KeyPair;
    Ok(b64(pq_pair(seed)?.public_key().as_ref()))
}

/// Signs text with the device's ML-DSA-65 key and returns the signature as base64url (3,309 bytes raw).
pub fn pq_sign(seed: &[u8; 32], text: &str) -> Result<String, String> {
    let k = pq_pair(seed)?;
    let mut sig = vec![0u8; aws_lc_rs::signature::ML_DSA_65_SIGNING.signature_len()];
    let n = k
        .sign(text.as_bytes(), &mut sig)
        .map_err(|_| "the post-quantum signature failed".to_string())?;
    sig.truncate(n);
    Ok(b64(&sig))
}

/// True when sig (base64url) is pk's (base64url) ML-DSA-65 signature of text; the web Admin checks with this.
pub fn pq_verify(pk: &str, text: &str, sig: &str) -> bool {
    use base64::Engine;
    let d = |x: &str| base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(x.trim()).ok();
    let (Some(pk), Some(sig)) = (d(pk), d(sig)) else {
        return false;
    };
    if pk.len() != aws_lc_rs::signature::ML_DSA_65_SIGNING.public_key_len()
        || sig.len() != aws_lc_rs::signature::ML_DSA_65_SIGNING.signature_len()
    {
        return false;
    }
    aws_lc_rs::signature::UnparsedPublicKey::new(&aws_lc_rs::signature::ML_DSA_65, &pk)
        .verify(text.as_bytes(), &sig)
        .is_ok()
}

/// Signs text with the secret key and returns the signature as base64url.
pub fn sign(sk: &[u8; 64], text: &str) -> String {
    let mut sig = [0u8; 64];
    let _ = dryoc::classic::crypto_sign::crypto_sign_detached(&mut sig, text.as_bytes(), sk);
    b64(&sig)
}

/// The clock as seconds since 1970 (UTC).
pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// The next call number: higher than the last one and never below the clock in milliseconds, so a restored old
/// web-link.json still sends numbers the web has not seen.
pub fn next_seq(last: u64) -> u64 {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    (last + 1).max(ms)
}

/// The HTTPS client for the link: HTTPS only, no redirects (a redirect could send the signed call elsewhere), and a
/// 35-second limit (the web holds a sync up to 20 seconds).
pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| format!("cannot start the link: {e}"))
}

/// Reads the web's answer: its JSON on success, or its own sentence as the error.
async fn answer<T: for<'de> Deserialize<'de>>(r: reqwest::Response) -> Result<T, String> {
    let status = r.status();
    let bytes = r
        .bytes()
        .await
        .map_err(|e| format!("the web Admin's answer was cut off: {e}"))?;
    if bytes.len() > 256 * 1024 {
        return Err("the web Admin's answer was too large".into());
    }
    if status.is_success() {
        return serde_json::from_slice(&bytes)
            .map_err(|_| "the web Admin answered with something DreamSuite cannot read".to_string());
    }
    let said = serde_json::from_slice::<serde_json::Value>(&bytes).ok().and_then(|v| {
        v.get("error")
            .and_then(|e| e.as_str())
            .map(|s| s.chars().take(300).collect::<String>())
    });
    Err(said.unwrap_or_else(|| format!("the web Admin answered {status}")))
}

/// The answer to a pairing.
#[derive(Debug, Deserialize)]
pub struct Paired {
    pub device: String,
    pub name: String,
}

/// Pairs: sends the code, name and public key, signed with the new key, to the web Admin at origin.
pub async fn pair(
    c: &reqwest::Client,
    origin: &str,
    code: &str,
    name: &str,
    seed: &[u8; 32],
) -> Result<Paired, String> {
    let (pk, sk) = keys(seed);
    let text = pair_text(code, name, origin);
    let body = serde_json::json!({
        "code": code, "name": name, "pubkey": b64(&pk), "sig": sign(&sk, &text),
        "pqkey": pq_public(seed)?, "pqsig": pq_sign(seed, &text)?,
    });
    let r = c
        .post(format!("{origin}/api/link/pair"))
        .json(&body)
        .send()
        .await
        .map_err(|e| reach(origin, &e))?;
    let p: Paired = answer(r).await?;
    if !valid_device(&p.device) {
        return Err("the web Admin gave a device id DreamSuite does not recognise".into());
    }
    Ok(p)
}

/// One signed call to a path on the web Admin; the caller saves cfg.seq afterwards.
pub async fn call<T: for<'de> Deserialize<'de>>(
    c: &reqwest::Client,
    cfg: &mut Cfg,
    seed: &[u8; 32],
    path: &str,
    body: &serde_json::Value,
) -> Result<T, String> {
    let (_, sk) = keys(seed);
    let bytes = serde_json::to_vec(body).map_err(|e| e.to_string())?;
    cfg.seq = next_seq(cfg.seq);
    let at = now();
    let text = signed_text("POST", path, &cfg.device, cfg.seq, at, &bytes);
    let sig = sign(&sk, &text);
    let pq = pq_sign(seed, &text)?;
    let r = c
        .post(format!("{}{path}", cfg.origin))
        .header("Content-Type", "application/json")
        .header("X-DS-Device", &cfg.device)
        .header("X-DS-Seq", cfg.seq.to_string())
        .header("X-DS-At", at.to_string())
        .header("X-DS-Sig", sig)
        .header("X-DS-Sig-PQ", pq)
        .header("X-DS-PQ-Key", pq_public(seed)?)
        .body(bytes)
        .send()
        .await
        .map_err(|e| reach(&cfg.origin, &e))?;
    answer(r).await
}

/// A sentence for a call that did not reach the web Admin.
fn reach(origin: &str, e: &reqwest::Error) -> String {
    if e.is_timeout() {
        format!("{origin} did not answer in time")
    } else {
        format!("cannot reach {origin}: check the address and this PC's internet ({e})")
    }
}

/// Require hybrid key exchange for every connection to Admin, including pairing.
pub fn hybrid_client() -> Result<reqwest::Client, String> {
    use rustls_platform_verifier::BuilderVerifierExt;
    let mut provider = rustls::crypto::aws_lc_rs::default_provider();
    provider
        .kx_groups
        .retain(|g| g.name() == rustls::NamedGroup::X25519MLKEM768);
    let tls = rustls::ClientConfig::builder_with_provider(provider.into())
        .with_protocol_versions(&[&rustls::version::TLS13])
        .map_err(|e| e.to_string())?
        .with_platform_verifier()
        .map_err(|e| e.to_string())?
        .with_no_client_auth();
    reqwest::Client::builder()
        .tls_backend_preconfigured(tls)
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| e.to_string())
}

/// Verify a scoped packet before acknowledging the revision to Admin.
pub async fn context(cfg: &mut Cfg, seed: &[u8; 32], expected: &str) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let v = call::<serde_json::Value>(
        &hybrid_client()?,
        cfg,
        seed,
        "/api/link/context",
        &serde_json::json!({}),
    )
    .await?;
    let body = v["body"].as_str().ok_or("Missing Mission context")?;
    if expected.len() != 64 || hex::encode(Sha256::digest(body.as_bytes())) != expected {
        return Err("Mission context changed. Sync again.".into());
    }
    Ok(body.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_post_quantum_half_signs_and_checks_and_matches_the_web_vector() {
        let seed = [7u8; 32];
        let pk = pq_public(&seed).unwrap();
        assert_eq!(pk, pq_public(&seed).unwrap(), "the same seed makes the same key");
        assert_ne!(pk, pq_public(&[8u8; 32]).unwrap());
        use base64::Engine;
        let raw = |x: &str| {
            base64::engine::general_purpose::URL_SAFE_NO_PAD
                .decode(x)
                .unwrap()
                .len()
        };
        assert_eq!(raw(&pk), 1952);
        let sig = pq_sign(&seed, "a call").unwrap();
        assert_eq!(raw(&sig), 3309);
        assert!(pq_verify(&pk, "a call", &sig));
        assert!(!pq_verify(&pk, "another call", &sig));
        assert!(!pq_verify(&pq_public(&[8u8; 32]).unwrap(), "a call", &sig));
        assert!(!pq_verify(&pk, "a call", &sig[..sig.len() - 8]));
        assert!(!pq_verify("", "a call", &sig) && !pq_verify(&pk, "a call", "not base64!"));
        // The vector web/test/link-vector.test.mjs checks with the add-on: the key from seed 7 and one signature.
        let v: serde_json::Value = serde_json::from_str(include_str!("../../web/test/link-vector.pq.json")).unwrap();
        assert_eq!(v["key"], pk);
        assert!(pq_verify(&pk, v["text"].as_str().unwrap(), v["sig"].as_str().unwrap()));
    }

    /// Writes web/test/link-vector.pq.json once: cargo test -p dreamsuite-core write_pq_vector -- --ignored
    #[test]
    #[ignore]
    fn write_pq_vector() {
        let seed = [7u8; 32];
        let text = "dreamsuite-link/1\nPOST\n/api/link/sync\n0123456789abcdef01234567\n42\n1800000000\n44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a";
        let v =
            serde_json::json!({ "text": text, "key": pq_public(&seed).unwrap(), "sig": pq_sign(&seed, text).unwrap() });
        std::fs::write(
            concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/test/link-vector.pq.json"),
            v.to_string() + "\n",
        )
        .unwrap();
    }

    #[test]
    fn the_signature_matches_the_web_check() {
        // Same seed, text and signature as web/test/link-vector.test.mjs, which checks it with Node's own Ed25519.
        let seed = [7u8; 32];
        let (pk, sk) = keys(&seed);
        assert_eq!(b64(&pk), "6kpsY-KcUgq-9VB7Ey7F-ZVHdq6-vnuSQh7qaRRG0iw");
        let text = signed_text(
            "POST",
            "/api/link/sync",
            "0123456789abcdef01234567",
            42,
            1_800_000_000,
            b"{}",
        );
        assert_eq!(text, "dreamsuite-link/1\nPOST\n/api/link/sync\n0123456789abcdef01234567\n42\n1800000000\n44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
        assert_eq!(sign(&sk, &text), include_str!("../../web/test/link-vector.sig").trim());
    }

    #[test]
    fn a_brief_is_kept_per_mission_and_an_empty_one_removed() {
        let d = std::env::temp_dir().join(format!("ds-briefs-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let b = Brief {
            mission: "Apollo".into(),
            version: "7".into(),
            body: Some("Apollo is a sign-in service.".into()),
        };
        brief_write(&d, "apollo", &b).unwrap();
        assert_eq!(brief_read(&d, "apollo"), Some(b));
        assert!(brief_write(&d, "../x", &Brief::default()).is_err(), "only Mission ids");
        assert_eq!(brief_read(&d, "../apollo"), None);
        brief_write(
            &d,
            "apollo",
            &Brief {
                mission: "Apollo".into(),
                version: String::new(),
                body: Some(String::new()),
            },
        )
        .unwrap();
        assert_eq!(brief_read(&d, "apollo"), None, "no brief any more");
        let r: SyncReply = serde_json::from_str(r#"{"linked":true,"brief":{"mission":"Apollo","version":"7","body":null},"said":[{"ok":false,"text":"refused"}]}"#).unwrap();
        assert_eq!(r.brief.unwrap().body, None);
        assert_eq!(r.said[0].text, "refused");
        assert_eq!(r.waiting, None, "an older web Admin sends none");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn names_codes_and_ids_are_checked() {
        assert_eq!(device_name("  Tower   PC ").unwrap(), "Tower PC");
        assert!(device_name("<b>").is_err());
        assert!(device_name("").is_err());
        assert!(device_name(&"x".repeat(41)).is_err());
        assert_eq!(pair_key("abcd-ef23").unwrap(), "ABCDEF23");
        assert!(pair_key("abc").is_err());
        assert!(valid_device("0123456789abcdef01234567"));
        assert!(!valid_device("0123456789ABCDEF01234567"));
        assert!(!valid_device("../x"));
    }

    #[test]
    fn call_numbers_only_go_up() {
        let a = next_seq(0);
        assert!(next_seq(a) > a);
        assert_eq!(next_seq(u64::MAX / 2), u64::MAX / 2 + 1);
    }

    #[test]
    fn the_link_file_round_trips_and_holds_no_secret() {
        let d = std::env::temp_dir().join(format!("ds-link-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert!(read(&d).is_none());
        let c = Cfg {
            origin: "https://admin.example.com".into(),
            device: "0123456789abcdef01234567".into(),
            name: "Tower".into(),
            seq: 5,
        };
        write(&d, &c).unwrap();
        assert_eq!(read(&d), Some(c));
        assert!(!std::fs::read_to_string(d.join(FILE))
            .unwrap()
            .to_lowercase()
            .contains("key"));
        remove(&d);
        assert!(read(&d).is_none());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn gate_counts_come_from_the_home_summary() {
        assert_eq!(gate_from_home(&serde_json::json!({ "found": false })), None);
        assert_eq!(gate_from_home(&serde_json::json!({ "found": true, "runs": 0 })), None);
        let g = gate_from_home(
            &serde_json::json!({ "found": true, "runs": 40, "fixing": 2, "week": { "runs": 12, "passRate": 0.754 } }),
        )
        .unwrap();
        assert_eq!(
            g,
            Gate {
                runs: 12,
                pass_rate: Some(75),
                fixing: 2,
                validation: None
            }
        );
        let j = serde_json::to_value(&g).unwrap();
        assert_eq!(j["passRate"], 75);
    }

    #[test]
    fn review_asks_are_checked_and_cut_to_the_web_limits() {
        let good = ReviewAsk {
            id: "a".repeat(24),
            kind: "brief".into(),
            title: "<i>Sign in</i>".into(),
            question: "Why?\nWhat next?\u{7}".into(),
            tickets: (0..30)
                .map(|n| ReviewTicket {
                    no: n,
                    kind: "bug".into(),
                    title: "t".into(),
                    body: "line one\nline two".into(),
                })
                .collect(),
        };
        let bad_id = ReviewAsk {
            id: "../x".into(),
            ..good.clone()
        };
        let bad_kind = ReviewAsk {
            kind: "run".into(),
            ..good.clone()
        };
        let c = reviews_clean(&[bad_id, bad_kind, good]);
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].title, "iSign in/i");
        assert_eq!(c[0].question, "Why?\nWhat next?");
        assert_eq!(c[0].tickets.len(), REVIEW_TICKETS);
        assert_eq!(c[0].tickets[0].body, "line one\nline two");
        let r: SyncReply = serde_json::from_str(
            r#"{"linked":true,"said":[{"ok":true,"text":"saved","title":"AI review answer"}],"reviews":[]}"#,
        )
        .unwrap();
        assert_eq!(r.said[0].title, "AI review answer");
        assert!(r.reviews.is_empty());
    }

    #[test]
    fn waiting_lines_are_kept_plain_and_short() {
        let w = Waiting {
            total: 2,
            lines: vec![
                WaitLine {
                    kind: "ticket".into(),
                    words: "Your answer needed: <b>#4</b>\u{7} Sign in".into(),
                },
                WaitLine {
                    kind: "script".into(),
                    words: "nope".into(),
                },
                WaitLine {
                    kind: "work".into(),
                    words: "x".repeat(400),
                },
                WaitLine {
                    kind: "chat".into(),
                    words: "   ".into(),
                },
            ],
        };
        let c = waiting_clean(&w);
        assert_eq!(c.lines.len(), 2);
        assert_eq!(c.lines[0].words, "Your answer needed: b#4/b Sign in");
        assert_eq!(c.lines[1].words.chars().count(), WAIT_LINE_MAX);
        assert_eq!(c.total, 2);
        let many = Waiting {
            total: 0,
            lines: vec![
                WaitLine {
                    kind: "chat".into(),
                    words: "1 unread".into()
                };
                40
            ],
        };
        assert_eq!(waiting_clean(&many).lines.len(), WAIT_LINES);
        assert_eq!(
            waiting_clean(&many).total,
            WAIT_LINES as u32,
            "never fewer than the lines kept"
        );
    }
}
