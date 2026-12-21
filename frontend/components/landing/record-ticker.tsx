/*
 * A slow wall of procurement records drifting behind the copy, after Coupa's
 * "Own your spend" band: eleven 36px rows, each a seamless -50% marquee with
 * durations cycling 285/375/465/330/420 s and a -6.3 s offset per row. The
 * records are illustrative, built from a fixed seed so every render matches.
 */

type Entry = { tag: string; label: string; value: string; delta: string };

const works = ["Rural road rehabilitation", "Bridge works", "Water supply network", "School construction", "Flood protection works", "Irrigation canals", "Health centre upgrade", "Solar mini-grids"];
const goods = ["Laboratory equipment", "Textbook printing", "Medical supplies", "IT hardware", "Vehicles and motorcycles", "Water meters"];
const consulting = ["Design supervision", "Feasibility study", "Social audit", "Environmental assessment", "Capacity building", "Project management support"];
const lessonsText = ["Late design approvals", "Short bid period", "Land access delays", "Weak market response", "Complaint during evaluation", "Price adjustment missing"];
const methods = ["RFB", "RFQ", "QCBS", "CQS", "LCS", "DC"];
const DURATIONS = [285, 375, 465, 330, 420];
const ROWS = 11;
const PER_ROW = 23;

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function buildRow(row: number): Entry[] {
  const next = seeded(row * 7919 + 17);
  const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)];
  return Array.from({ length: PER_ROW }, () => {
    const kind = next();
    const months = (Math.round((4 + next() * 14) * 2) / 2).toFixed(1);
    const shift = Math.round((next() * 4 - 2) * 2) / 2;
    const delta = `${shift > 0 ? "+" : shift < 0 ? "−" : "±"}${Math.abs(shift).toFixed(1)} mo`;
    if (kind < .38) return { tag: `PKG W-${String(Math.floor(next() * 900) + 100)}`, label: pick(works), value: `${pick(["RFB", "RFQ"])} · ${months} mo`, delta };
    if (kind < .6) return { tag: `PKG G-${String(Math.floor(next() * 900) + 100)}`, label: pick(goods), value: `${pick(["RFB", "RFQ", "DC"])} · ${months} mo`, delta };
    if (kind < .82) return { tag: `PKG C-${String(Math.floor(next() * 900) + 100)}`, label: pick(consulting), value: `${pick(methods.slice(2))} · ${months} mo`, delta };
    return { tag: `LSN ${String(Math.floor(next() * 9000) + 1000)}`, label: pick(lessonsText), value: "Lesson", delta: `${Math.floor(next() * 40) + 3} cites` };
  });
}

const rows = Array.from({ length: ROWS }, (_, index) => buildRow(index));

export function RecordTicker() {
  return (
    <section className="record-ticker" aria-labelledby="record-ticker-title">
      <div className="record-ticker-wall" aria-hidden="true">
        {rows.map((entries, index) => (
          <div className="record-ticker-row" key={index}>
            <div
              className="record-ticker-track"
              style={{ animationDuration: `${DURATIONS[index % DURATIONS.length]}s`, animationDelay: `${-6.3 * index}s` }}
            >
              {[...entries, ...entries].map((entry, item) => (
                <span className="record-ticker-item" key={item}>
                  <span>{entry.tag}</span>
                  <span className="record-ticker-label">{entry.label}</span>
                  <span className="record-ticker-value">{entry.value}</span>
                  <span className="record-ticker-delta">{entry.delta}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="wrap record-ticker-copy">
        <div>
          <h2 id="record-ticker-title">Plan every package from start to finish</h2>
          <p>From the first scope note to the signed contract, PRISM draws on World Bank procurement records, project documents and lessons from completed operations. Policies and standards set the rules. PRISM recommends, cites every source, and leaves each decision with an accountable specialist.</p>
        </div>
        <p className="record-ticker-note">Records shown are illustrative.</p>
      </div>
    </section>
  );
}
