from main import RateLimiter


def test_an_address_is_let_in_again_once_a_minute_has_passed():
    limiter = RateLimiter(limit=2, seconds=60)

    assert [limiter.allow("a", now) for now in (0, 30, 59)] == [True, True, False]
    assert limiter.allow("b", 59)
    assert limiter.allow("a", 60)
    assert not limiter.allow("a", 61)


def test_old_addresses_are_forgotten_so_memory_does_not_grow():
    limiter = RateLimiter(limit=2, seconds=60)
    for number in range(100):
        limiter.allow(f"address {number}", 0)

    limiter.allow("newcomer", 61)

    assert len(limiter) == 1
