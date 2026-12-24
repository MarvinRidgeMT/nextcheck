"""Changes to one circle must take turns.

If two saves overlapped, number 6 could be visible before number 5 and a phone would
skip 5 forever. If an invite and a removal overlapped, a lost phone could get back in.
"""

import asyncio
from concurrent.futures import ThreadPoolExecutor

import asyncpg
import pytest

from conftest import TEST_DATABASE_URL, Phone, join_as_phone, start_circle


def finishes_during_another_save(phone: Phone, request) -> tuple[bool, int]:
    """Run a request while another save in the same circle is still open."""

    async def go():
        other_save = await asyncpg.connect(TEST_DATABASE_URL)
        try:
            transaction = other_save.transaction()
            await transaction.start()
            await other_save.execute(
                "UPDATE circles SET head = head + 1 WHERE id = $1::text::uuid",
                phone.circle_id,
            )
            with ThreadPoolExecutor(1) as pool:
                future = pool.submit(request)
                await asyncio.sleep(0.3)
                finished_early = future.done()
                await transaction.commit()
                response = await asyncio.wrap_future(future)
            return finished_early, response.status_code
        finally:
            await other_save.close()

    return asyncio.run(go())


@pytest.mark.parametrize(
    ("action", "status"), [("post events", 200), ("invite", 201), ("revoke", 204)]
)
def test_a_change_waits_for_an_open_save_in_the_same_circle(
    client, phone, action, status
):
    lost = join_as_phone(client, phone)
    request = {
        "post events": lambda: phone.post(phone.event()),
        "invite": phone.invite,
        "revoke": lambda: phone.revoke(lost.device_id),
    }[action]

    assert finishes_during_another_save(phone, request) == (False, status)


def test_an_event_saved_after_an_open_save_gets_the_next_number(phone):
    finishes_during_another_save(phone, lambda: phone.post(phone.event()))

    # The hand-made save took number 1.
    assert [e["seq"] for e in phone.get().json()["events"]] == [2]


def test_circles_do_not_wait_for_each_other(client, phone):
    stranger = start_circle(client)

    assert finishes_during_another_save(
        phone, lambda: stranger.post(stranger.event())
    ) == (True, 200)
