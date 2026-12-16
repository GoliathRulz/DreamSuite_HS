//! THE WEATHER for Samantha. The user's town is asked once and kept in the app's own settings; nothing looks up where
//! the computer is. Two fixed hosts, HTTPS only, no redirects, a size cap, read only: Open-Meteo's geocoding (town name
//! to a place) and its forecast (the place's latitude and longitude to the weather). Free for non-commercial use under
//! CC BY 4.0 (https://open-meteo.com/en/terms): every answer carries the credit. The page passes only a town name,
//! checked here. Two towns can share a name: the search returns up to MAX_CHOICES matches, each named down to its
//! county and country, a "Town, State" or "Town, Country" narrows them here, and the user picks one; the page names a
//! match only by its place in the list the app keeps, never by coordinates.
//! Flow: the user types a town once; find asks Open-Meteo's geocoder, the pick is saved; now asks the forecast API and
//! report_from turns its JSON into what Samantha shows and says.
//! Works with: lib.rs (weather_* commands), ui/samstage.js (the forecast wall).
use serde::{Deserialize, Serialize};

/// The Open-Meteo addresses, the largest answer read, and the credit the weather card shows.
const GEO: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST: &str = "https://api.open-meteo.com/v1/forecast";
const MAX_BODY: usize = 256 * 1024;
pub const CREDIT: &str = "Weather data by Open-Meteo.com (CC BY 4.0)";
/// What the weather commands answer while the user has turned the weather off (the page offers to turn it back on).
pub const OFF: &str = "weather-off";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Place {
    pub name: String,
    pub region: String,
    pub country: String,
    pub lat: f64,
    pub lon: f64,
    pub fahrenheit: bool,
    /// The county or district (Open-Meteo's admin2), so two towns of one name in one state still differ.
    #[serde(default)]
    pub area: String,
    /// The first postal code Open-Meteo lists for the place, if any.
    #[serde(default)]
    pub postcode: String,
}

/// At most this many matches are offered to pick from.
pub const MAX_CHOICES: usize = 8;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Day {
    pub date: String,
    pub high: f64,
    pub low: f64,
    pub rain_chance: Option<f64>,
    pub code: i64,
    pub words: String,
}

/// One spot on Samantha's forecast map: the kept town (dir "") or a point about 50 miles (80 km) out in one of eight
/// directions. The map is a compass map around the town, not a drawn country map: Open-Meteo names no places there.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Spot {
    pub dir: String,
    pub temp: f64,
    pub code: i64,
    pub words: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Report {
    pub place: Place,
    pub temp: f64,
    pub feels: f64,
    pub code: i64,
    pub words: String,
    pub wind: f64,
    pub today: Day,
    pub tomorrow: Option<Day>,
    pub days: Vec<Day>,
    pub map: Vec<Spot>,
    pub map_reach: String,
    pub unit: String,
    pub wind_unit: String,
    pub credit: String,
}

/// Days asked for: ten (Open-Meteo gives up to 16).
pub const DAYS: usize = 10;
/// The eight map directions, clockwise from north, and how far out (km) the map's outer spots sit.
pub const DIRS: [&str; 8] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const REACH_KM: f64 = 80.0;

/// A town as typed: a name, a zip or postal code, or "Town, State" / "Town, Country". 2 to 80 letters, digits,
/// spaces and the marks town names use. Nothing else reaches the network.
pub fn clean_town(t: &str) -> Result<String, String> {
    if t.chars().any(|c| c.is_control()) {
        return Err("a town is one line of letters, digits and spaces".into());
    }
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    let n = t.chars().count();
    if !(2..=80).contains(&n) {
        return Err("type a town, a zip code, or Town, State (2 to 80 letters)".into());
    }
    if !t
        .chars()
        .all(|c| c.is_alphanumeric() || c == ' ' || c == '-' || c == '\'' || c == '.' || c == ',')
    {
        return Err("a town has letters, digits, spaces and - ' . , only".into());
    }
    if t.matches(',').count() > 2 {
        return Err("use at most two commas, as in Columbus, Ohio".into());
    }
    Ok(t)
}

/// US states and territories by their two-letter postal code, so "Columbus, OH" narrows like "Columbus, Ohio".
const US_STATES: [(&str, &str); 56] = [
    ("AL", "Alabama"),
    ("AK", "Alaska"),
    ("AZ", "Arizona"),
    ("AR", "Arkansas"),
    ("CA", "California"),
    ("CO", "Colorado"),
    ("CT", "Connecticut"),
    ("DE", "Delaware"),
    ("DC", "District of Columbia"),
    ("FL", "Florida"),
    ("GA", "Georgia"),
    ("HI", "Hawaii"),
    ("ID", "Idaho"),
    ("IL", "Illinois"),
    ("IN", "Indiana"),
    ("IA", "Iowa"),
    ("KS", "Kansas"),
    ("KY", "Kentucky"),
    ("LA", "Louisiana"),
    ("ME", "Maine"),
    ("MD", "Maryland"),
    ("MA", "Massachusetts"),
    ("MI", "Michigan"),
    ("MN", "Minnesota"),
    ("MS", "Mississippi"),
    ("MO", "Missouri"),
    ("MT", "Montana"),
    ("NE", "Nebraska"),
    ("NV", "Nevada"),
    ("NH", "New Hampshire"),
    ("NJ", "New Jersey"),
    ("NM", "New Mexico"),
    ("NY", "New York"),
    ("NC", "North Carolina"),
    ("ND", "North Dakota"),
    ("OH", "Ohio"),
    ("OK", "Oklahoma"),
    ("OR", "Oregon"),
    ("PA", "Pennsylvania"),
    ("RI", "Rhode Island"),
    ("SC", "South Carolina"),
    ("SD", "South Dakota"),
    ("TN", "Tennessee"),
    ("TX", "Texas"),
    ("UT", "Utah"),
    ("VT", "Vermont"),
    ("VA", "Virginia"),
    ("WA", "Washington"),
    ("WV", "West Virginia"),
    ("WI", "Wisconsin"),
    ("WY", "Wyoming"),
    ("PR", "Puerto Rico"),
    ("GU", "Guam"),
    ("VI", "U.S. Virgin Islands"),
    ("AS", "American Samoa"),
    ("MP", "Northern Mariana Islands"),
];

/// Splits "Town, State" into the name searched for and the words that narrow the matches ("" when there are none).
pub fn split_town(t: &str) -> (String, Vec<String>) {
    let mut parts = t.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
    let name = parts.next().unwrap_or_default();
    (name, parts.collect())
}

/// Whether a match fits every narrowing word: its state, county, country or country code, or a US state's code.
pub fn fits(p: &Place, code: &str, want: &[String]) -> bool {
    want.iter().all(|w| {
        let w = w.to_lowercase();
        let state = US_STATES
            .iter()
            .find(|(c, _)| c.eq_ignore_ascii_case(&w))
            .map(|(_, n)| n.to_lowercase());
        [&p.region, &p.area, &p.country, &code.to_string(), &p.postcode]
            .iter()
            .any(|f| {
                let f = f.to_lowercase();
                !f.is_empty() && (f == w || state.as_deref() == Some(f.as_str()) || (w.len() > 3 && f.starts_with(&w)))
            })
    })
}

/// The words a person reads to tell two matches apart: "Columbus, Franklin County, Ohio, United States".
pub fn label(p: &Place) -> String {
    [p.name.as_str(), p.area.as_str(), p.region.as_str(), p.country.as_str()]
        .iter()
        .filter(|x| !x.is_empty())
        .fold(Vec::<&str>::new(), |mut v, x| {
            if !v.contains(x) {
                v.push(x);
            }
            v
        })
        .join(", ")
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
        61 => "light rain",
        63 => "rain",
        65 => "heavy rain",
        66 | 67 => "freezing rain",
        71 => "light snow",
        73 => "snow",
        75 => "heavy snow",
        77 => "snow grains",
        80..=82 => "rain showers",
        85 | 86 => "snow showers",
        95 => "thunderstorms",
        96 | 99 => "thunderstorms with hail",
        _ => "unsettled weather",
    }
}

/// Calls a fixed Open-Meteo address and returns its JSON, with a size cap.
async fn get(client: &reqwest::Client, url: reqwest::Url) -> Result<serde_json::Value, String> {
    let mut res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("cannot reach the weather service: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("the weather service answered {}", res.status().as_u16()));
    }
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = res
        .chunk()
        .await
        .map_err(|e| format!("the weather answer broke off: {e}"))?
    {
        if body.len() + chunk.len() > MAX_BODY {
            return Err("the weather answer is too large".into());
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| "the weather answer is not JSON".to_string())
}

/// Reads the geocoding answer: every match, with its country code (for narrowing), in Open-Meteo's order.
pub fn places_from(v: &serde_json::Value) -> Vec<(Place, String)> {
    let Some(list) = v.get("results").and_then(|r| r.as_array()) else {
        return Vec::new();
    };
    list.iter()
        .filter_map(|r| {
            let s = |k: &str| {
                r.get(k)
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .chars()
                    .take(80)
                    .collect::<String>()
            };
            let lat = r.get("latitude").and_then(|x| x.as_f64())?;
            let lon = r.get("longitude").and_then(|x| x.as_f64())?;
            if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
                return None;
            }
            let code = s("country_code");
            // Fahrenheit where it is the everyday unit (United States and its territories, Liberia, a few others).
            let fahrenheit = [
                "US", "PR", "GU", "VI", "AS", "MP", "LR", "BS", "BZ", "KY", "PW", "FM", "MH",
            ]
            .contains(&code.as_str());
            let postcode = r
                .get("postcodes")
                .and_then(|a| a.as_array())
                .and_then(|a| a.first())
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .chars()
                .take(12)
                .collect();
            Some((
                Place {
                    name: s("name"),
                    region: s("admin1"),
                    country: s("country"),
                    lat,
                    lon,
                    fahrenheit,
                    area: s("admin2"),
                    postcode,
                },
                code,
            ))
        })
        .collect()
}

/// The matches to offer: narrowed by the words after a comma, the same place listed twice dropped, at most MAX_CHOICES.
pub fn choices(found: Vec<(Place, String)>, want: &[String]) -> Vec<Place> {
    let mut out: Vec<Place> = Vec::new();
    for (p, code) in found {
        if !fits(&p, &code, want) {
            continue;
        }
        if out
            .iter()
            .any(|q| label(q) == label(&p) && (q.lat - p.lat).abs() < 0.05 && (q.lon - p.lon).abs() < 0.05)
        {
            continue;
        }
        out.push(p);
        if out.len() == MAX_CHOICES {
            break;
        }
    }
    out
}

/// Reads the forecast answer.
/// Turns Open-Meteo's forecast JSON into today, tomorrow, ten days and the map.
pub fn report_from(place: &Place, v: &serde_json::Value) -> Result<Report, String> {
    let cur = v.get("current").ok_or("the forecast has no current weather")?;
    let f = |o: &serde_json::Value, k: &str| o.get(k).and_then(|x| x.as_f64());
    let daily = v.get("daily").ok_or("the forecast has no days")?;
    let col = |k: &str, i: usize| {
        daily
            .get(k)
            .and_then(|a| a.as_array())
            .and_then(|a| a.get(i))
            .and_then(|x| x.as_f64())
    };
    let day = |i: usize| -> Option<Day> {
        let date = daily
            .get("time")
            .and_then(|a| a.as_array())
            .and_then(|a| a.get(i))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .chars()
            .take(10)
            .collect();
        let code = col("weather_code", i)? as i64;
        Some(Day {
            date,
            high: col("temperature_2m_max", i)?,
            low: col("temperature_2m_min", i)?,
            rain_chance: col("precipitation_probability_max", i),
            code,
            words: words(code).to_string(),
        })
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
        map_reach: if place.fahrenheit {
            "50 mi".into()
        } else {
            "80 km".into()
        },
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
        out.push((
            y.clamp(-89.9, 89.9),
            if x > 180.0 {
                x - 360.0
            } else if x < -180.0 {
                x + 360.0
            } else {
                x
            },
        ));
    }
    out
}

/// Reads the map answer: Open-Meteo returns a list of structures, one per point, when several are asked at once.
pub fn map_from(v: &serde_json::Value) -> Vec<Spot> {
    let Some(list) = v.as_array() else { return Vec::new() };
    if list.len() != 9 {
        return Vec::new();
    }
    list.iter()
        .enumerate()
        .filter_map(|(i, o)| {
            let c = o.get("current")?;
            let code = c.get("weather_code").and_then(|x| x.as_i64()).unwrap_or(-1);
            Some(Spot {
                dir: if i == 0 { String::new() } else { DIRS[i - 1].to_string() },
                temp: c.get("temperature_2m")?.as_f64()?,
                code,
                words: words(code).to_string(),
            })
        })
        .collect()
}

/// Every match for what was typed. The name before a comma is searched (Open-Meteo matches a name or a postal code),
/// up to 50 results, and the words after it narrow them here, so "Columbus, OH" and "Columbus, Georgia" both work.
pub async fn find(town: &str) -> Result<Vec<Place>, String> {
    let town = clean_town(town)?;
    let (name, want) = split_town(&town);
    if name.chars().count() < 2 {
        return Err("type a town, a zip code, or Town, State".into());
    }
    let url = reqwest::Url::parse_with_params(
        GEO,
        &[
            ("name", name.as_str()),
            ("count", "50"),
            ("language", "en"),
            ("format", "json"),
        ],
    )
    .map_err(|e| e.to_string())?;
    let found = choices(places_from(&get(&crate::updates::client()?, url).await?), &want);
    if found.is_empty() {
        return Err(if want.is_empty() {
            "no place by that name or code was found".into()
        } else {
            format!("no {name} was found in {}", want.join(", "))
        });
    }
    Ok(found)
}

/// Fetches the current forecast for the saved town.
pub async fn now(place: &Place) -> Result<Report, String> {
    let (lat, lon) = (format!("{:.4}", place.lat), format!("{:.4}", place.lon));
    let mut q: Vec<(&str, &str)> = vec![
        ("latitude", &lat),
        ("longitude", &lon),
        (
            "current",
            "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
        ),
        (
            "daily",
            "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
        ),
        ("timezone", "auto"),
        ("forecast_days", "10"),
    ];
    if place.fahrenheit {
        q.push(("temperature_unit", "fahrenheit"));
        q.push(("wind_speed_unit", "mph"));
    }
    let client = crate::updates::client()?;
    let url = reqwest::Url::parse_with_params(FORECAST, &q).map_err(|e| e.to_string())?;
    let mut r = report_from(place, &get(&client, url).await?)?;
    // the map: one more call for the nine points; a failure here leaves the map empty, the forecast still answers
    let pts = spots_around(place.lat, place.lon);
    let lats = pts.iter().map(|p| format!("{:.4}", p.0)).collect::<Vec<_>>().join(",");
    let lons = pts.iter().map(|p| format!("{:.4}", p.1)).collect::<Vec<_>>().join(",");
    let mut m: Vec<(&str, &str)> = vec![
        ("latitude", &lats),
        ("longitude", &lons),
        ("current", "temperature_2m,weather_code"),
        ("timezone", "auto"),
    ];
    if place.fahrenheit {
        m.push(("temperature_unit", "fahrenheit"));
    }
    if let Ok(url) = reqwest::Url::parse_with_params(FORECAST, &m) {
        if let Ok(v) = get(&client, url).await {
            r.map = map_from(&v);
        }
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
        assert_eq!(clean_town("43215").unwrap(), "43215");
        assert_eq!(clean_town("Columbus,  OH").unwrap(), "Columbus, OH");
        for bad in [
            "x",
            "",
            "a/b",
            "http://evil",
            "town?x=1",
            "../etc",
            "Paris&count=99",
            "line\nbreak",
            "a,b,c,d",
            "43215#",
        ] {
            assert!(clean_town(bad).is_err(), "{bad}");
        }
        assert_eq!(
            split_town("Columbus, OH"),
            ("Columbus".to_string(), vec!["OH".to_string()])
        );
        assert_eq!(split_town("43215"), ("43215".to_string(), vec![]));
    }

    #[test]
    fn reads_a_match_and_a_forecast() {
        // Shapes as Open-Meteo's geocoding and forecast documentation show them.
        let g = serde_json::json!({"results":[{"name":"Columbus","latitude":39.96118,"longitude":-82.99879,"country_code":"US","country":"United States","admin1":"Ohio"}]});
        let p = places_from(&g).remove(0).0;
        assert_eq!(
            (p.name.as_str(), p.region.as_str(), p.fahrenheit),
            ("Columbus", "Ohio", true)
        );
        let f = serde_json::json!({"current":{"temperature_2m":31.4,"apparent_temperature":24.0,"weather_code":71,"wind_speed_10m":9.2},
            "daily":{"time":["2026-12-12","2026-12-13"],"temperature_2m_max":[34.0,40.1],"temperature_2m_min":[22.5,28.0],"precipitation_probability_max":[60,10],"weather_code":[73,3]}});
        let r = report_from(&p, &f).unwrap();
        assert_eq!(r.words, "light snow");
        assert_eq!(r.today.words, "snow");
        assert_eq!(r.tomorrow.unwrap().words, "overcast");
        assert_eq!(r.unit, "°F");
        assert!(r.credit.contains("Open-Meteo"));
        assert!(places_from(&serde_json::json!({"results":[]})).is_empty());
        assert!(places_from(&serde_json::json!({})).is_empty());
        let paris = places_from(&serde_json::json!({"results":[{"name":"Paris","latitude":48.85,"longitude":2.35,"country_code":"FR","country":"France"}]})).remove(0).0;
        assert!(!paris.fahrenheit);
        assert_eq!(r.days.len(), 2);
        assert_eq!(r.days[1].date, "2026-12-13");
        assert_eq!(r.code, 71);
    }

    #[test]
    fn towns_of_one_name_are_told_apart_and_narrowed() {
        // Shapes as Open-Meteo's geocoding documentation shows them (admin2, postcodes, country_code).
        let g = serde_json::json!({"results":[
            {"name":"Columbus","latitude":39.96,"longitude":-82.99,"country_code":"US","country":"United States","admin1":"Ohio","admin2":"Franklin","postcodes":["43085","43201"]},
            {"name":"Columbus","latitude":32.46,"longitude":-84.99,"country_code":"US","country":"United States","admin1":"Georgia","admin2":"Muscogee"},
            {"name":"Columbus","latitude":39.20,"longitude":-85.92,"country_code":"US","country":"United States","admin1":"Indiana","admin2":"Bartholomew"},
            {"name":"Columbus","latitude":39.96,"longitude":-82.99,"country_code":"US","country":"United States","admin1":"Ohio","admin2":"Franklin"},
            {"name":"Columbus","latitude":95.0,"longitude":0.0,"country_code":"US","country":"United States"}]});
        let all = choices(places_from(&g), &[]);
        assert_eq!(all.len(), 3, "the off-map match and the repeat are dropped");
        assert_eq!(label(&all[0]), "Columbus, Franklin, Ohio, United States");
        assert_eq!(all[0].postcode, "43085");
        let oh = choices(places_from(&g), &["OH".into()]);
        assert_eq!((oh.len(), oh[0].region.as_str()), (1, "Ohio"));
        assert_eq!(choices(places_from(&g), &["georgia".into()])[0].area, "Muscogee");
        assert_eq!(choices(places_from(&g), &["Indiana".into(), "US".into()]).len(), 1);
        assert!(choices(places_from(&g), &["Texas".into()]).is_empty());
        // a saved town from before this change still reads (area and postcode default to empty)
        let old: Place = serde_json::from_str(
            r#"{"name":"Paris","region":"","country":"France","lat":48.85,"lon":2.35,"fahrenheit":false}"#,
        )
        .unwrap();
        assert_eq!(label(&old), "Paris, France");
    }

    #[test]
    fn the_map_has_the_town_and_eight_directions() {
        let p = spots_around(39.96, -82.99);
        assert_eq!(p.len(), 9);
        assert!(
            p[1].0 > p[0].0 && (p[1].1 - p[0].1).abs() < 1e-9,
            "north is straight up"
        );
        assert!(p[3].1 > p[0].1, "east is to the right");
        let edge = spots_around(10.0, 179.9);
        assert!(edge.iter().all(|q| (-180.0..=180.0).contains(&q.1)));
        let one = |t: f64| serde_json::json!({"current":{"temperature_2m":t,"weather_code":3}});
        let list = serde_json::Value::Array((0..9).map(|i| one(30.0 + i as f64)).collect());
        let m = map_from(&list);
        assert_eq!(m.len(), 9);
        assert_eq!(
            (m[0].dir.as_str(), m[1].dir.as_str(), m[8].dir.as_str()),
            ("", "N", "NW")
        );
        assert!(map_from(&serde_json::json!({"current":{}})).is_empty());
    }
}
