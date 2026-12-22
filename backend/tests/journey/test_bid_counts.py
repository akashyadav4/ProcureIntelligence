"""How many bids a Contract Award notice lists. A joint venture is several names against one price, so a bid is a price line, not a name."""
from procintel.journey import bid_counts

HEAD = "Contract Award | Project: | P1-X | Bid/Contract Reference No: | R-1 | Awarded Bidder(s): | "
ALONE = HEAD + "A LTD (11) | addr | Country: Kenya | Bid Price at Opening | KES 10 | Evaluated Bid Price | KES 10 | Signed Contract price | KES 10"
JV = HEAD + "A LTD (11) | Country: Kenya | B LTD (12) | Country: Kenya | Bid Price at Opening | KES 10 | Evaluated Bid Price | KES 10 | Signed Contract price | KES 10"
OTHERS = " | Evaluated Bidder(s): | C (13) | Country: Kenya | D (14) | Country: Kenya | Bid Price at Opening | KES 11 | Evaluated Bid Price | KES 11 | E (15) | Bid Price at Opening | KES 12 | Evaluated Bid Price | KES 12"
REJECTED = " | Rejected Bidder(s): | F (16) | Country: Kenya | Bid Price at Opening | KES 9 | Evaluated Bid Price | KES | Reason for Rejection | Non Responsive"


def test_a_bid_is_a_price_line_not_a_name():
    assert bid_counts.in_notice(JV + OTHERS + REJECTED) == 4


def test_a_notice_that_lists_only_the_winner_does_not_say_how_many_bid():
    assert bid_counts.in_notice(ALONE) is None and bid_counts.in_notice("Contract Award | Awarded Firm(s): | X") is None


def test_the_latest_version_counts_and_lots_are_not_added_up():
    rows = [("P1/R-1", "0", "Works", ALONE + OTHERS), ("P1/R-1", "1", "Works", ALONE + OTHERS + REJECTED), ("P1/R-2", "0", "Lot 1", ALONE + OTHERS), ("P1/R-2", "0", "Lot 2", ALONE + REJECTED), ("P1/R-3", "0", "x", ALONE)]
    assert bid_counts.by_package(rows) == {"P1/R-1": 4}
