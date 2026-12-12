//! THE WEATHER for Samantha (Goliath, 2026-12-12: "ask about the weather (it will check the weather based on
//! location)"). The user's town is asked once and kept in the app's own settings; nothing looks up where the computer
//! is. Two fixed hosts, HTTPS only, no redirects, a size cap, read only: Open-Meteo's geocoding (town name to a place)
//! and its forecast (the place's latitude and longitude to the weather). Free for non-commercial use under CC BY 4.0
//! (https://open-meteo.com/en/terms): every answer carries the credit. The page passes only a town name, checked here.
use serde::{Deserialize, Serialize};

const GEO: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST: &str = "https://api.open-meteo.com/v1/forecast";
const MAX_BODY: usize = 256 * 1024;
pub const CREDIT: &str = "Weather data by Open-Meteo.com (CC BY 4.0)";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Place { pub name: String, pub region: String, pub country: String, pub lat: f64, pub lon: f64, pub fahrenheit: bool }

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Day { pub date: String, pub high: f64, pub low: f64, pub rain_chance: Option<f64>, pub code: i64, pub words: String }

/// One spot on Samantha's forecast map: the kept town (dir "") or a point about 50 miles (80 km) out in one of eight
/// directions. The map is a compass map around the town, not a drawn country map: Open-Meteo names no places there.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Spot { pub dir: String, pub temp: f64, pub code: i64, pub words: String }

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Report { pub place: Place, pub temp: f64, pub feels: f64, pub code: i64, pub words: String, pub wind: f64, pub today: Day, pub tomorrow: Option<Day>,
    pub days: Vec<Day>, pub map: Vec<Spot>, pub map_reach: String, pub unit: String, pub wind_unit: String, pub credit: String }

/// Days asked for: ten (Goliath, 2026-12-12: "can also do the 10-day forecast"; Open-Meteo gives up to 16).
pub const DAYS: usize = 10;
/// The eight map directions, clockwise from north, and how far out (km) the map's outer spots sit.
pub const DIRS: [&str; 8] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const REACH_KM: f64 = 80.0;

/// A town name as typed: 2 to 80 letters, spaces and the marks town names use. Nothing else reaches the network.
pub fn clean_town(t: &str) -> Result<String, String> {
    let t = t.trim();
    let n = t.chars().count();
    if !(2..=80).contains(&n) { return Err("type a town name of 2 to 80 letters".into()); }
    if !t.chars().all(|c| c.is_alphabetic() || c == ' ' || c == '-' || c == '\'' || c == '.' || c == ',') {
        return Err("a town name has letters, spaces and - ' . , only".into());
    }
    Ok(t.to_string())
}

/// The words for a WMO weather code, as Open-Meteo's forecast documentation lists them.
pub fn words(code: i64) -> &'static str {
    match code {
        0 => "clear sky",
        1 => "mainly clear",
        2 => "partly cloudy",
        3 => "overcast",
        45 | 48 => "fog",
        51 | 53 | 55 => "drizzle",
        56 | 57 => "freezing drizzle",
        61 => "light rain", 63 => "rain", 65 => "heavy rain",
        66 | 67 => "freezing rain",
        71 => "light snow", 73 => "snow", 75 => "heavy snow",
        77 => "snow grains",
        80 | 81 | 82 => "rain showers",
        85 | 86 => "snow showers",
        95 => "thunderstorms",
        96 | 99 => "thunderstorms with hail",
        _ => "unsettled weather",
    }
}

async fn get(client: &reqwest::Client, url: reqwest::Url) -> Result<serde_json::Value, String> {
    let mut res = client.get(url).send().await.map_err(|e| format!("cannot reach the weather service: {e}"))?;
    if !res.status().is_success() { return Err(format!("the weather service answered {}", res.status().as_u16())); }
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| format!("the weather answer broke off: {e}"))? {
        if body.len() + chunk.len() > MAX_BODY { return Err("the weather answer is too large".into()); }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| "the weather answer is not JSON".to_string())
}

/// Reads the geocoding answer's first match.
pub fn place_from(v: &serde_json::Value) -> Result<Place, String> {
    let r = v.get("results").and_then(|r| r.as_array()).and_then(|a| a.first()).ok_or("no town by that name was found")?;
    let s = |k: &str| r.get(k).and_then(|x| x.as_str()).unwrap_or("").chars().take(80).collect::<String>();
    let lat = r.get("latitude").and_then(|x| x.as_f64()).ok_or("the match has no latitude")?;
    let lon = r.get("longitude").and_then(|x| x.as_f64()).ok_or("the match has no longitude")?;
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) { return Err("the match is not on the map".into()); }
    let code = s("country_code");
    // Fahrenheit where it is the everyday unit (United States and its territories, Liberia, a few others).
    let fahrenheit = ["US", "PR", "GU", "VI", "AS", "MP", "LR", "BS", "BZ", "KY", "PW", "FM", "MH"].contains(&code.as_str());
    Ok(Place { name: s("name"), region: s("admin1"), country: s("country"), lat, lon, fahrenheit })
}

/// Reads the forecast answer.
pub fn report_from(place: &Place, v: &serde_json::Value) -> Result<Report, String> {
    let cur = v.get("current").ok_or("the forecast has no current weather")?;
    let f = |o: &serde_json::Value, k: &str| o.get(k).and_then(|x| x.as_f64());
    let daily = v.get("daily").ok_or("the forecast has no days")?;
    let col = |k: &str, i: usize| daily.get(k).and_then(|a| a.as_array()).and_then(|a| a.get(i)).and_then(|x| x.as_f64());
    let day = |i: usize| -> Option<Day> {
        let date = daily.get("time").and_then(|a| a.as_array()).and_then(|a| a.get(i)).and_then(|x| x.as_str()).unwrap_or("").chars().take(10).collect();
        let code = col("weather_code", i)? as i64;
        Some(Day { date, high: col("temperature_2m_max", i)?, low: col("temperature_2m_min", i)?, rain_chance: col("precipitation_probability_max", i),
            code, words: words(code).to_string() })
    };
    let days: Vec<Day> = (0..DAYS).map_while(day).collect();
    let code = cur.get("weather_code").and_then(|x| x.as_i64()).unwrap_or(-1);
    Ok(Report {
        place: place.clone(),
        temp: f(cur, "temperature_2m").ok_or("no temperature")?,
        feels: f(cur, "apparent_temperature").unwrap_or(f64::NAN),
        code,
        words: words(code).to_string(),
        wind: f(cur, "wind_speed_10m").unwrap_or(0.0),
        today: day(0).ok_or("the forecast has no today")?,
        tomorrow: day(1),
        days,
        map: Vec::new(),
        map_reach: if place.fahrenheit { "50 mi".into() } else { "80 km".into() },
        unit: if place.fahrenheit { "°F".into() } else { "°C".into() },
        wind_unit: if place.fahrenheit { "mph".into() } else { "km/h".into() },
        credit: CREDIT.into(),
    })
}

/// The nine map points: the town, then the eight directions about REACH_KM out (degrees of longitude shrink toward
/// the poles, so the east-west step grows with 1 / cos(latitude), capped near the poles).
pub fn spots_around(lat: f64, lon: f64) -> Vec<(f64, f64)> {
    let dlat = REACH_KM / 111.0;
    let dlon = dlat / lat.to_radians().cos().max(0.2);
    let mut out = vec![(lat, lon)];
    for i in 0..8 {
        let a = (i as f64) * std::f64::consts::FRAC_PI_4;
        let (y, x) = (lat + dlat * a.cos(), lon + dlon * a.sin());
        out.push((y.clamp(-89.9, 89.9), if x > 180.0 { x - 360.0 } else if x < -180.0 { x + 360.0 } else { x }));
    }
    out
}

/// Reads the map answer: Open-Meteo returns a list of structures, one per point, when several are asked at once.
pub fn map_from(v: &serde_json::Value) -> Vec<Spot> {
    let Some(list) = v.as_array() else { return Vec::new() };
    if list.len() != 9 { return Vec::new(); }
    list.iter().enumerate().filter_map(|(i, o)| {
        let c = o.get("current")?;
        let code = c.get("weather_code").and_then(|x| x.as_i64()).unwrap_or(-1);
        Some(Spot { dir: if i == 0 { String::new() } else { DIRS[i - 1].to_string() }, temp: c.get("temperature_2m")?.as_f64()?, code, words: words(code).to_string() })
    }).collect()
}

pub async fn find(town: &str) -> Result<Place, String> {
    let town = clean_town(town)?;
    let url = reqwest::Url::parse_with_params(GEO, &[("name", town.as_str()), ("count", "1"), ("language", "en"), ("format", "json")]).map_err(|e| e.to_string())?;
    place_from(&get(&crate::updates::client()?, url).await?)
}

pub async fn now(place: &Place) -> Result<Report, String> {
    let (lat, lon) = (format!("{:.4}", place.lat), format!("{:.4}", place.lon));
    let mut q: Vec<(&str, &str)> = vec![("latitude", &lat), ("longitude", &lon),
        ("current", "temperature_2m,apparent_temperature,weather_code,wind_speed_10m"),
        ("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"),
        ("timezone", "auto"), ("forecast_days", "10")];
    if place.fahrenheit { q.push(("temperature_unit", "fahrenheit")); q.push(("wind_speed_unit", "mph")); }
    let client = crate::updates::client()?;
    let url = reqwest::Url::parse_with_params(FORECAST, &q).map_err(|e| e.to_string())?;
    let mut r = report_from(place, &get(&client, url).await?)?;
    // the map: one more call for the nine points; a failure here leaves the map empty, the forecast still answers
    let pts = spots_around(place.lat, place.lon);
    let lats = pts.iter().map(|p| format!("{:.4}", p.0)).collect::<Vec<_>>().join(",");
    let lons = pts.iter().map(|p| format!("{:.4}", p.1)).collect::<Vec<_>>().join(",");
    let mut m: Vec<(&str, &str)> = vec![("latitude", &lats), ("longitude", &lons), ("current", "temperature_2m,weather_code"), ("timezone", "auto")];
    if place.fahrenheit { m.push(("temperature_unit", "fahrenheit")); }
    if let Ok(url) = reqwest::Url::parse_with_params(FORECAST, &m) {
        if let Ok(v) = get(&client, url).await { r.map = map_from(&v); }
    }
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_town_names_go_out() {
        assert_eq!(clean_town("  Columbus ").unwrap(), "Columbus");
        assert!(clean_town("São Paulo").is_ok());
        assert!(clean_town("St. John's, NL").is_ok());
        for bad in ["x", "", "a/b", "http://evil", "town?x=1", "../etc", "Paris&count=99", "line\nbreak"] { assert!(clean_town(bad).is_err(), "{bad}"); }
    }

    #[test]
    fn reads_a_match_and_a_forecast() {
        // Shapes as Open-Meteo's geocoding and forecast documentation show them.
        let g = serde_json::json!({"results":[{"name":"Columbus","latitude":39.96118,"longitude":-82.99879,"country_code":"US","country":"United States","admin1":"Ohio"}]});
        let p = place_from(&g).unwrap();
        assert_eq!((p.name.as_str(), p.region.as_str(), p.fahrenheit), ("Columbus", "Ohio", true));
        let f = serde_json::json!({"current":{"temperature_2m":31.4,"apparent_temperature":24.0,"weather_code":71,"wind_speed_10m":9.2},
            "daily":{"time":["2026-12-12","2026-12-13"],"temperature_2m_max":[34.0,40.1],"temperature_2m_min":[22.5,28.0],"precipitation_probability_max":[60,10],"weather_code":[73,3]}});
        let r = report_from(&p, &f).unwrap();
        assert_eq!(r.words, "light snow");
        assert_eq!(r.today.words, "snow");
        assert_eq!(r.tomorrow.unwrap().words, "overcast");
        assert_eq!(r.unit, "°F");
        assert!(r.credit.contains("Open-Meteo"));
        assert!(place_from(&serde_json::json!({"results":[]})).is_err());
        let paris = place_from(&serde_json::json!({"results":[{"name":"Paris","latitude":48.85,"longitude":2.35,"country_code":"FR","country":"France"}]})).unwrap();
        assert!(!paris.fahrenheit);
        assert_eq!(r.days.len(), 2);
        assert_eq!(r.days[1].date, "2026-12-13");
        assert_eq!(r.code, 71);
    }

    #[test]
    fn the_map_has_the_town_and_eight_directions() {
        let p = spots_around(39.96, -82.99);
        assert_eq!(p.len(), 9);
        assert!(p[1].0 > p[0].0 && (p[1].1 - p[0].1).abs() < 1e-9, "north is straight up");
        assert!(p[3].1 > p[0].1, "east is to the right");
        let edge = spots_around(10.0, 179.9);
        assert!(edge.iter().all(|q| (-180.0..=180.0).contains(&q.1)));
        let one = |t: f64| serde_json::json!({"current":{"temperature_2m":t,"weather_code":3}});
        let list = serde_json::Value::Array((0..9).map(|i| one(30.0 + i as f64)).collect());
        let m = map_from(&list);
        assert_eq!(m.len(), 9);
        assert_eq!((m[0].dir.as_str(), m[1].dir.as_str(), m[8].dir.as_str()), ("", "N", "NW"));
        assert!(map_from(&serde_json::json!({"current":{}})).is_empty());
    }
}
