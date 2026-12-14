use crate::motion::DRIVER;

pub fn choose(wanted: i32, seats: i32, usable: impl Fn(i32) -> bool) -> Option<i32> {
    if wanted > DRIVER && usable(wanted) {
        return Some(wanted);
    }
    if wanted == DRIVER {
        return usable(DRIVER).then_some(DRIVER);
    }
    (0..seats.max(0)).find(|s| usable(*s))
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_wanted_seat_when_it_is_free() {
        assert_eq!(choose(2, 4, |_| true), Some(2));
    }

    #[test]
    fn falls_back_to_the_first_free_passenger_seat() {
        assert_eq!(choose(1, 4, |s| s != 1 && s != 0), Some(2));
        assert_eq!(choose(1, 4, |_| false), None);
        assert_eq!(choose(3, 2, |s| s == 1), Some(1));
    }

    #[test]
    fn the_driver_seat_is_never_taken_by_a_passenger() {
        assert_eq!(choose(0, 4, |s| s == DRIVER), None);
        assert_eq!(choose(DRIVER, 4, |s| s != DRIVER), None);
        assert_eq!(choose(DRIVER, 4, |_| true), Some(DRIVER));
    }
}
