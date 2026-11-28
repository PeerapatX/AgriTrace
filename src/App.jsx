// AgriTraceApp.jsx
// ติดตั้ง: npm i ethers   (ใช้ ethers v6)
// วิธีใช้: ใส่ CONTRACT_ADDRESS หลัง deploy แล้ว import <AgriTraceApp /> ใน main.jsx
// QR Code: ให้ QR ชี้ไปที่ https://your-site/?batch=<id> หน้านี้จะค้นหาให้อัตโนมัติ

import { useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract } from "ethers";

const CONTRACT_ADDRESS = "0x803ae42520F9282bA700F95487eC8e0EaBDaB1eC";

const ABI = [
  "function stakeholders(address) view returns (string name, uint8 role, bool active)",
  "function registerStakeholder(address account, string name, uint8 role)",
  "function registerBatch(string lotCode, string productName, uint64 harvestDate, string origin, string certification) returns (uint256)",
  "function requestTransfer(uint256 id, address to, string note)",
  "function acceptTransfer(uint256 id, string note)",
  "function updateStatus(uint256 id, uint8 newStatus, string note)",
  "function recallBatch(uint256 id, string reason)",
  "function batchCount() view returns (uint256)",
  "function getBatch(uint256 id) view returns (tuple(uint256 id, string lotCode, string productName, uint64 harvestDate, string origin, string certification, address farmer, address currentHolder, address pendingHolder, uint8 status, bool recalled, string recallReason))",
  "function getHistory(uint256 id) view returns (tuple(uint64 timestamp, address actor, address counterparty, uint8 status, string action, string note)[])",
];

const ROLES = ["ไม่มีสิทธิ์", "ผู้ดูแลระบบ", "เกษตรกร", "ผู้ขนส่ง", "ผู้จัดจำหน่าย"];
const STATUS = ["เก็บเกี่ยวแล้ว", "อยู่ระหว่างขนส่ง", "ถึงคลังสินค้า", "ถึงร้านค้า", "ถูกเรียกคืน"];
const ACTIONS = {
  REGISTER: "ลงทะเบียนล็อตสินค้า",
  TRANSFER_REQUEST: "ส่งมอบสินค้า (รอผู้รับยืนยัน)",
  TRANSFER_ACCEPT: "รับมอบสินค้า",
  STATUS: "อัปเดตสถานะ",
  RECALL: "เรียกคืนสินค้า",
};

const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "-");
const fmtDate = (ts) => new Date(Number(ts) * 1000).toLocaleString("th-TH");

export default function AgriTraceApp() {
  const [account, setAccount] = useState("");
  const [contract, setContract] = useState(null);
  const [me, setMe] = useState({ name: "", role: 0, active: false });
  const [tab, setTab] = useState("trace");
  const [msg, setMsg] = useState(null); // {type, text}
  const [busy, setBusy] = useState(false);

  // ผลตรวจสอบย้อนกลับ
  const [batchId, setBatchId] = useState("");
  const [batch, setBatch] = useState(null);
  const [history, setHistory] = useState([]);

  const role = me.active ? me.role : 0;

  // ---------- เชื่อมต่อกระเป๋า ----------
  async function connect() {
    if (!window.ethereum) return setMsg({ type: "err", text: "ไม่พบ MetaMask" });
    const provider = new BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const addr = await signer.getAddress();
    const c = new Contract(CONTRACT_ADDRESS, ABI, signer);
    const s = await c.stakeholders(addr);
    setAccount(addr);
    setContract(c);
    setMe({ name: s.name, role: Number(s.role), active: s.active });
  }

  // อ่านข้อมูลโดยไม่ต้องล็อกอิน (ผู้บริโภค)
  async function getReadContract() {
    if (contract) return contract;
    if (!window.ethereum) throw new Error("ไม่พบ MetaMask");
    const provider = new BrowserProvider(window.ethereum);
    return new Contract(CONTRACT_ADDRESS, ABI, provider);
  }

  async function run(fn, okText) {
    setBusy(true);
    setMsg(null);
    try {
      const tx = await fn();
      if (tx?.wait) await tx.wait();
      setMsg({ type: "ok", text: okText });
      return true;
    } catch (e) {
      setMsg({ type: "err", text: e.reason || e.shortMessage || e.message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // ---------- 5. ตรวจสอบย้อนกลับ ----------
  async function trace(id = batchId) {
    if (!id) return;
    setBusy(true);
    setMsg(null);
    try {
      const c = await getReadContract();
      const b = await c.getBatch(id);
      const h = await c.getHistory(id);
      setBatch(b);
      setHistory([...h]);
    } catch (e) {
      setBatch(null);
      setHistory([]);
      setMsg({ type: "err", text: "ไม่พบล็อตสินค้านี้" });
    } finally {
      setBusy(false);
    }
  }

  // สแกน QR -> ?batch=ID
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("batch");
    if (id) {
      setBatchId(id);
      trace(id);
    }
    // eslint-disable-next-line
  }, []);

  const tabs = useMemo(() => {
    const t = [{ k: "trace", label: "ตรวจสอบย้อนกลับ" }];
    if (role === 1) t.push({ k: "admin", label: "ลงทะเบียนผู้เกี่ยวข้อง" });
    if (role === 2) t.push({ k: "batch", label: "ลงทะเบียนล็อต" });
    if (role >= 2) t.push({ k: "custody", label: "ส่งมอบ / รับมอบ" });
    if (role >= 2) t.push({ k: "status", label: "อัปเดตสถานะ" });
    if (role >= 1) t.push({ k: "recall", label: "เรียกคืนสินค้า" });
    return t;
  }, [role]);

  return (
    <div className="at">
      <style>{css}</style>

      <header className="at-head">
        <div>
          <h1>GreenFarm Traceability</h1>
          <p>ตรวจสอบแหล่งที่มาของผักและผลไม้ปลอดภัยด้วย Blockchain</p>
        </div>
        {account ? (
          <div className="at-me">
            <strong>{me.active ? me.name : "ผู้บริโภค"}</strong>
            <span>
              {ROLES[role]} · {short(account)}
            </span>
          </div>
        ) : (
          <button className="primary" onClick={connect}>
            เชื่อมต่อกระเป๋า
          </button>
        )}
      </header>

      <nav className="at-tabs">
        {tabs.map((t) => (
          <button key={t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)}>
            {t.label}
          </button>
        ))}
      </nav>

      {msg && <div className={`at-msg ${msg.type}`}>{msg.text}</div>}

      <main>
        {tab === "trace" && (
          <section>
            <div className="row">
              <input
                placeholder="รหัสล็อต (Batch ID) หรือสแกน QR Code"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && trace()}
              />
              <button className="primary" disabled={busy} onClick={() => trace()}>
                ค้นหา
              </button>
            </div>

            {batch && (
              <>
                {batch.recalled && (
                  <div className="at-msg err">
                    สินค้าล็อตนี้ถูกเรียกคืน — เหตุผล: {batch.recallReason}
                  </div>
                )}
                <dl className="card">
                  <Row k="สินค้า" v={`${batch.productName} (${batch.lotCode})`} />
                  <Row k="สถานะปัจจุบัน" v={STATUS[Number(batch.status)]} />
                  <Row k="แหล่งผลิต" v={batch.origin} />
                  <Row k="วันที่เก็บเกี่ยว" v={new Date(Number(batch.harvestDate) * 1000).toLocaleDateString("th-TH")} />
                  <Row k="ข้อมูลรับรอง" v={batch.certification} />
                  <Row k="เกษตรกร" v={short(batch.farmer)} />
                  <Row k="ผู้ครอบครองปัจจุบัน" v={short(batch.currentHolder)} />
                  {batch.pendingHolder !== "0x0000000000000000000000000000000000000000" && (
                    <Row k="รอผู้รับยืนยัน" v={short(batch.pendingHolder)} />
                  )}
                </dl>

                <h3>เส้นทางของสินค้า</h3>
                <ol className="timeline">
                  {history.map((h, i) => (
                    <li key={i}>
                      <b>{ACTIONS[h.action] || h.action}</b>
                      <span>
                        {fmtDate(h.timestamp)} · โดย {short(h.actor)}
                        {h.counterparty !== "0x0000000000000000000000000000000000000000" && ` ↔ ${short(h.counterparty)}`}
                      </span>
                      <em>สถานะ: {STATUS[Number(h.status)]}</em>
                      {h.note && <p>{h.note}</p>}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        )}

        {tab === "admin" && (
          <Form
            title="ลงทะเบียนผู้เกี่ยวข้อง"
            busy={busy}
            fields={[
              { k: "account", label: "Wallet Address" },
              { k: "name", label: "ชื่อ / องค์กร" },
              { k: "role", label: "บทบาท", type: "select", options: [["2", "เกษตรกร"], ["3", "ผู้ขนส่ง"], ["4", "ผู้จัดจำหน่าย"], ["1", "ผู้ดูแลระบบ"]] },
            ]}
            onSubmit={(f) =>
              run(() => contract.registerStakeholder(f.account, f.name, Number(f.role || 2)), "ลงทะเบียนผู้เกี่ยวข้องสำเร็จ")
            }
          />
        )}

        {tab === "batch" && (
          <Form
            title="ลงทะเบียนล็อตสินค้า"
            busy={busy}
            fields={[
              { k: "lotCode", label: "รหัสล็อต" },
              { k: "productName", label: "ชื่อสินค้า" },
              { k: "harvestDate", label: "วันที่เก็บเกี่ยว", type: "date" },
              { k: "origin", label: "แหล่งผลิต" },
              { k: "certification", label: "ข้อมูลรับรอง (เช่น GAP)" },
            ]}
            onSubmit={(f) =>
              run(
                () =>
                  contract.registerBatch(
                    f.lotCode,
                    f.productName,
                    Math.floor(new Date(f.harvestDate).getTime() / 1000),
                    f.origin,
                    f.certification
                  ),
                "ลงทะเบียนล็อตสำเร็จ ดูรหัสล็อตได้ที่แท็บตรวจสอบย้อนกลับ"
              )
            }
          />
        )}

        {tab === "custody" && (
          <>
            <Form
              title="ส่งมอบสินค้า (ผู้ครอบครองปัจจุบัน)"
              busy={busy}
              submitLabel="ส่งมอบ"
              fields={[
                { k: "id", label: "Batch ID" },
                { k: "to", label: "Wallet ผู้รับ" },
                { k: "note", label: "หมายเหตุ", required: false },
              ]}
              onSubmit={(f) => run(() => contract.requestTransfer(f.id, f.to, f.note || ""), "ส่งคำขอส่งมอบแล้ว รอผู้รับยืนยัน")}
            />
            <Form
              title="รับมอบสินค้า (ผู้รับ)"
              busy={busy}
              submitLabel="ยืนยันรับมอบ"
              fields={[
                { k: "id", label: "Batch ID" },
                { k: "note", label: "หมายเหตุ", required: false },
              ]}
              onSubmit={(f) => run(() => contract.acceptTransfer(f.id, f.note || ""), "รับมอบสินค้าสำเร็จ")}
            />
          </>
        )}

        {tab === "status" && (
          <Form
            title="อัปเดตสถานะสินค้า"
            busy={busy}
            fields={[
              { k: "id", label: "Batch ID" },
              { k: "status", label: "สถานะใหม่", type: "select", options: [["0", STATUS[0]], ["1", STATUS[1]], ["2", STATUS[2]], ["3", STATUS[3]]] },
              { k: "note", label: "หมายเหตุ", required: false },
            ]}
            onSubmit={(f) => run(() => contract.updateStatus(f.id, Number(f.status || 0), f.note || ""), "อัปเดตสถานะสำเร็จ")}
          />
        )}

        {tab === "recall" && (
          <Form
            title="แจ้งเตือนเรียกคืนสินค้า"
            busy={busy}
            danger
            submitLabel="เรียกคืนล็อตนี้"
            fields={[
              { k: "id", label: "Batch ID" },
              { k: "reason", label: "เหตุผลในการเรียกคืน" },
            ]}
            onSubmit={(f) => run(() => contract.recallBatch(f.id, f.reason), "บันทึกการเรียกคืนแล้ว")}
          />
        )}
      </main>
    </div>
  );
}

// ---------- ส่วนประกอบย่อย ----------
function Row({ k, v }) {
  return (
    <div className="kv">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Form({ title, fields, onSubmit, busy, submitLabel = "บันทึก", danger }) {
  const [f, setF] = useState({});
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const ok = fields.every((x) => x.required === false || f[x.k] || x.type === "select");

  return (
    <section className="card">
      <h3>{title}</h3>
      {fields.map((x) => (
        <label key={x.k}>
          {x.label}
          {x.type === "select" ? (
            <select value={f[x.k] ?? x.options[0][0]} onChange={(e) => set(x.k, e.target.value)}>
              {x.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          ) : (
            <input type={x.type || "text"} value={f[x.k] || ""} onChange={(e) => set(x.k, e.target.value)} />
          )}
        </label>
      ))}
      <button className={danger ? "danger" : "primary"} disabled={busy || !ok} onClick={() => onSubmit(f)}>
        {busy ? "กำลังทำรายการ…" : submitLabel}
      </button>
    </section>
  );
}

// ---------- สไตล์ ----------
const css = `
.at{--ink:#1d2b24;--leaf:#2f6b3f;--leaf-d:#1f4f2d;--soft:#f1f5ec;--line:#d6dfcf;--bad:#b3261e;
  font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);max-width:880px;margin:0 auto;padding:20px;line-height:1.6}
.at *{box-sizing:border-box}
.at-head{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;padding-bottom:16px;border-bottom:2px solid var(--leaf)}
.at-head h1{margin:0;font-size:1.5rem;color:var(--leaf-d)}
.at-head p{margin:0;color:#52625a;font-size:.95rem}
.at-me{display:flex;flex-direction:column;text-align:right;font-size:.9rem}
.at-me span{color:#52625a}
.at-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:16px 0}
.at-tabs button{border:1px solid var(--line);background:#fff;padding:8px 14px;border-radius:999px;cursor:pointer;font:inherit}
.at-tabs button.on{background:var(--leaf);color:#fff;border-color:var(--leaf)}
.at button:focus-visible,.at input:focus-visible,.at select:focus-visible{outline:3px solid #8fc79c;outline-offset:2px}
.at-msg{padding:10px 14px;border-radius:8px;margin-bottom:12px}
.at-msg.ok{background:#e4f3e7;color:var(--leaf-d)}
.at-msg.err{background:#fbe6e4;color:var(--bad)}
.card{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
.card h3{margin-top:0}
.row{display:flex;gap:8px;margin-bottom:16px}
.at input,.at select{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff}
.at label{display:block;margin-bottom:12px;font-size:.92rem;font-weight:600}
.at label input,.at label select{margin-top:4px;font-weight:400}
.primary,.danger{border:0;border-radius:8px;padding:9px 18px;font:inherit;font-weight:600;color:#fff;cursor:pointer;white-space:nowrap}
.primary{background:var(--leaf)}.primary:hover:not(:disabled){background:var(--leaf-d)}
.danger{background:var(--bad)}
.at button:disabled{opacity:.5;cursor:not-allowed}
.kv{display:flex;gap:12px;padding:6px 0;border-bottom:1px dashed var(--line)}
.kv:last-child{border:0}
.kv dt{width:160px;flex:none;color:#52625a}
.kv dd{margin:0;word-break:break-word}
dl{margin:0 0 16px}
.timeline{list-style:none;margin:0;padding:0 0 0 18px;border-left:3px solid var(--leaf)}
.timeline li{position:relative;padding:0 0 18px 14px;display:flex;flex-direction:column}
.timeline li::before{content:"";position:absolute;left:-27px;top:6px;width:13px;height:13px;border-radius:50%;background:#fff;border:3px solid var(--leaf)}
.timeline span{font-size:.85rem;color:#52625a}
.timeline em{font-size:.85rem;font-style:normal;color:var(--leaf-d)}
.timeline p{margin:4px 0 0}
@media (max-width:560px){.kv{flex-direction:column;gap:0}.kv dt{width:auto}}
`;