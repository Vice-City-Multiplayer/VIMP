#[derive(Debug, PartialEq)]
pub enum Miss {
    Empty,
    NotFound,
    Ambiguous(Vec<String>),
}

const MAX_SEAT: i32 = 15;
const AMBIGUOUS_SHOWN: usize = 4;
const FAR_LIFT: f32 = 1.0;

pub fn find_player(query: &str, players: &[(u32, &str)]) -> Result<u32, Miss> {
    let query = query.trim();
    if query.is_empty() {
        return Err(Miss::Empty);
    }
    let wanted = query.to_lowercase();
    if let Some((id, _)) = players.iter().find(|(_, name)| name.to_lowercase() == wanted) {
        return Ok(*id);
    }
    if let Some((id, _)) = query.parse::<u32>().ok().and_then(|n| players.iter().find(|(id, _)| *id == n)) {
        return Ok(*id);
    }
    let matches: Vec<&(u32, &str)> = players.iter().filter(|(_, name)| name.to_lowercase().starts_with(&wanted)).collect();
    match matches.as_slice() {
        [] => Err(Miss::NotFound),
        [(id, _)] => Ok(*id),
        many => Err(Miss::Ambiguous(many.iter().take(AMBIGUOUS_SHOWN).map(|(_, name)| name.to_string()).collect())),
    }
}

pub fn free_seat(max_passengers: i32, is_free: impl Fn(i32) -> bool) -> Option<i32> {
    (0..max_passengers.clamp(0, MAX_SEAT)).find(|seat| is_free(*seat))
}

pub fn far_target(p: [f32; 3]) -> [f32; 3] {
    [p[0], p[1], p[2] + FAR_LIFT]
}

pub fn beside(p: [f32; 3], heading_deg: f32) -> [f32; 3] {
    let side = (heading_deg + 90.0).to_radians();
    [p[0] - 1.5 * side.sin(), p[1] + 1.5 * side.cos(), p[2] + 0.5]
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLAYERS: [(u32, &str); 4] = [(1, "Rody"), (2, "rodolfo"), (3, "Ana"), (14, "Bo")];

    #[test]
    fn finds_players() {
        assert_eq!(find_player("ana", &PLAYERS), Ok(3));
        assert_eq!(find_player(" RODY ", &PLAYERS), Ok(1));
        assert_eq!(find_player("rodo", &PLAYERS), Ok(2));
        assert_eq!(find_player("14", &PLAYERS), Ok(14));
        assert_eq!(find_player("ro", &PLAYERS), Err(Miss::Ambiguous(vec!["Rody".into(), "rodolfo".into()])));
        assert_eq!(find_player("zed", &PLAYERS), Err(Miss::NotFound));
        assert_eq!(find_player("  ", &PLAYERS), Err(Miss::Empty));
    }

    #[test]
    fn picks_the_first_free_passenger_seat() {
        assert_eq!(free_seat(3, |s| s == 1), Some(1));
        assert_eq!(free_seat(3, |_| false), None);
        assert_eq!(free_seat(0, |_| true), None);
        assert_eq!(free_seat(-1, |_| true), None);
    }

    #[test]
    fn far_players_are_reached_one_metre_up() {
        assert_eq!(far_target([100.0, -50.0, 20.5]), [100.0, -50.0, 21.5]);
    }

    #[test]
    fn finds_far_players_through_a_longer_list() {
        let far: Vec<(u32, &str)> = vec![(3, "Ana"), (900, "Zed"), (901, "Zoe")];
        assert_eq!(find_player("zed", &far), Ok(900));
        assert_eq!(find_player("901", &far), Ok(901));
        assert_eq!(find_player("z", &far), Err(Miss::Ambiguous(vec!["Zed".into(), "Zoe".into()])));
    }

    #[test]
    fn lands_beside_the_player() {
        let p = beside([10.0, 20.0, 5.0], 0.0);
        assert!((p[0] - 8.5).abs() < 1e-4 && (p[1] - 20.0).abs() < 1e-4 && (p[2] - 5.5).abs() < 1e-4);
    }
}
