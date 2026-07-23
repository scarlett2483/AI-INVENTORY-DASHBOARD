import { useState, useEffect, useRef, useMemo } from "react";
import {
  LayoutDashboard, Package, History as HistoryIcon, BarChart3, Sparkles,
  MessageSquare, Plus, Trash2, Pencil, Search, X, Send, AlertTriangle,
  TrendingUp, TrendingDown, IndianRupee, Boxes, ArrowUpRight, ArrowDownRight,
  Loader2, RefreshCcw
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip as RTooltip, PieChart, Pie, Cell
} from "recharts";

// ---------- seed data ----------
const SEED_PRODUCTS = [
  { id: "P-1001", name: "Wireless Mouse", category: "Peripherals", price: 799, quantity: 42, reorderPoint: 20, supplier: "Logitech India" },
  { id: "P-1002", name: "Mechanical Keyboard", category: "Peripherals", price: 3499, quantity: 18, reorderPoint: 15, supplier: "Redgear" },
  { id: "P-1003", name: "27\" Monitor", category: "Displays", price: 14999, quantity: 7, reorderPoint: 10, supplier: "Samsung India" },
  { id: "P-1004", name: "Business Laptop", category: "Computers", price: 58999, quantity: 12, reorderPoint: 8, supplier: "Dell India" },
  { id: "P-1005", name: "USB-C Hub", category: "Accessories", price: 1299, quantity: 65, reorderPoint: 25, supplier: "Anker" },
  { id: "P-1006", name: "Webcam 1080p", category: "Peripherals", price: 2199, quantity: 9, reorderPoint: 12, supplier: "Logitech India" },
  { id: "P-1007", name: "Laptop Stand", category: "Accessories", price: 999, quantity: 30, reorderPoint: 15, supplier: "Boult" },
  { id: "P-1008", name: "External SSD 1TB", category: "Storage", price: 6999, quantity: 22, reorderPoint: 10, supplier: "WD India" },
];

const genId = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
const fmtDate = (d) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");

function seedHistoryAndSales(products) {
  const history = [];
  const sales = [];
  const now = Date.now();
  products.forEach((p) => {
    for (let i = 13; i >= 0; i--) {
      const sold = Math.max(0, Math.round((Math.random() * (p.reorderPoint / 3)) * (1 + Math.sin(i / 3))));
      if (sold > 0) {
        const ts = now - i * 86400000;
        history.push({ id: genId("H"), productId: p.id, productName: p.name, oldQty: null, newQty: null, delta: -sold, action: "Sold", timestamp: ts });
        sales.push({ id: genId("S"), productId: p.id, productName: p.name, qty: sold, revenue: sold * p.price, timestamp: ts });
      }
    }
  });
  return { history: history.sort((a, b) => b.timestamp - a.timestamp), sales };
}

async function callClaude(messages, system) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system,
      messages,
    }),
  });
  const data = await res.json();
  const text = (data.content || []).map((b) => b.text || "").join("\n");
  return text;
}

const COLORS = ["#F2A93B", "#3FBFAE", "#7C8CF8", "#E86A6A", "#8FD694", "#C084FC"];

export default function InventoryDashboard() {
  const [tab, setTab] = useState("dashboard");
  const [products, setProducts] = useState(SEED_PRODUCTS);
  const [history, setHistory] = useState([]);
  const [sales, setSales] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null); // {mode:'add'|'edit', product}
  const [predictions, setPredictions] = useState(null);
  const [predictLoading, setPredictLoading] = useState(false);
  const [predictError, setPredictError] = useState(null);
  const [chat, setChat] = useState([
    { role: "assistant", content: "Hi, I'm your inventory assistant. Ask me about stock levels, reorder suggestions, or sales trends." },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef(null);

  // ---------- persistence ----------
  useEffect(() => {
    (async () => {
      try {
        const p = await window.storage.get("products", false);
        const h = await window.storage.get("history", false);
        const s = await window.storage.get("sales", false);
        if (p && h && s) {
          setProducts(JSON.parse(p.value));
          setHistory(JSON.parse(h.value));
          setSales(JSON.parse(s.value));
        } else {
          const seeded = seedHistoryAndSales(SEED_PRODUCTS);
          setHistory(seeded.history);
          setSales(seeded.sales);
          await window.storage.set("products", JSON.stringify(SEED_PRODUCTS), false);
          await window.storage.set("history", JSON.stringify(seeded.history), false);
          await window.storage.set("sales", JSON.stringify(seeded.sales), false);
        }
      } catch (e) {
        const seeded = seedHistoryAndSales(SEED_PRODUCTS);
        setHistory(seeded.history);
        setSales(seeded.sales);
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const persist = async (next) => {
    try {
      if (next.products) await window.storage.set("products", JSON.stringify(next.products), false);
      if (next.history) await window.storage.set("history", JSON.stringify(next.history), false);
      if (next.sales) await window.storage.set("sales", JSON.stringify(next.sales), false);
    } catch (e) { /* non-fatal */ }
  };

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chat, chatLoading]);

  // ---------- derived ----------
  const lowStock = useMemo(() => products.filter((p) => p.quantity <= p.reorderPoint), [products]);
  const totalValue = useMemo(() => products.reduce((s, p) => s + p.price * p.quantity, 0), [products]);
  const todaySales = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return sales.filter((s) => s.timestamp >= start.getTime()).reduce((a, s) => a + s.revenue, 0);
  }, [sales]);

  const salesByDay = useMemo(() => {
    const map = {};
    sales.forEach((s) => {
      const d = new Date(s.timestamp);
      const key = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
      map[key] = (map[key] || 0) + s.revenue;
    });
    return Object.entries(map).map(([date, revenue]) => ({ date, revenue })).slice(-14);
  }, [sales]);

  const categoryBreakdown = useMemo(() => {
    const map = {};
    products.forEach((p) => { map[p.category] = (map[p.category] || 0) + p.quantity; });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.supplier.toLowerCase().includes(q));
  }, [products, search]);

  // ---------- actions ----------
  const addHistory = (entry) => setHistory((h) => {
    const next = [entry, ...h];
    persist({ history: next });
    return next;
  });

  const saveProduct = (form, mode) => {
    if (mode === "add") {
      const p = { ...form, id: genId("P"), quantity: Number(form.quantity), price: Number(form.price), reorderPoint: Number(form.reorderPoint) };
      const next = [p, ...products];
      setProducts(next); persist({ products: next });
      addHistory({ id: genId("H"), productId: p.id, productName: p.name, oldQty: 0, newQty: p.quantity, delta: p.quantity, action: "Added", timestamp: Date.now() });
    } else {
      const next = products.map((p) => p.id === form.id ? { ...form, quantity: Number(form.quantity), price: Number(form.price), reorderPoint: Number(form.reorderPoint) } : p);
      const old = products.find((p) => p.id === form.id);
      setProducts(next); persist({ products: next });
      if (old && Number(old.quantity) !== Number(form.quantity)) {
        addHistory({ id: genId("H"), productId: form.id, productName: form.name, oldQty: old.quantity, newQty: Number(form.quantity), delta: Number(form.quantity) - old.quantity, action: "Adjusted", timestamp: Date.now() });
      }
    }
    setModal(null);
  };

  const deleteProduct = (p) => {
    const next = products.filter((x) => x.id !== p.id);
    setProducts(next); persist({ products: next });
    addHistory({ id: genId("H"), productId: p.id, productName: p.name, oldQty: p.quantity, newQty: 0, delta: -p.quantity, action: "Removed", timestamp: Date.now() });
  };

  const quickAdjust = (p, delta) => {
    const newQty = Math.max(0, p.quantity + delta);
    const next = products.map((x) => x.id === p.id ? { ...x, quantity: newQty } : x);
    setProducts(next); persist({ products: next });
    addHistory({ id: genId("H"), productId: p.id, productName: p.name, oldQty: p.quantity, newQty, delta, action: delta < 0 ? "Sold" : "Restocked", timestamp: Date.now() });
    if (delta < 0) {
      const nextSales = [{ id: genId("S"), productId: p.id, productName: p.name, qty: -delta, revenue: -delta * p.price, timestamp: Date.now() }, ...sales];
      setSales(nextSales); persist({ sales: nextSales });
    }
  };

  const runPrediction = async () => {
    setPredictLoading(true); setPredictError(null);
    try {
      const summary = products.map((p) => {
        const recentSold = sales.filter((s) => s.productId === p.id).reduce((a, s) => a + s.qty, 0);
        return `${p.name} (id:${p.id}) | category:${p.category} | current stock:${p.quantity} | reorder point:${p.reorderPoint} | price:₹${p.price} | units sold last 14 days:${recentSold}`;
      }).join("\n");
      const system = "You are an inventory demand forecasting engine. Analyze the product data and respond ONLY with a raw JSON array (no markdown, no prose) of objects with keys: productId, productName, expectedDemand7d (integer), confidence (Low|Medium|High), recommendation (short string, max 15 words).";
      const text = await callClaude([{ role: "user", content: `Here is current inventory and 14-day sales data:\n${summary}\n\nForecast 7-day demand for each product and give a restocking recommendation.` }], system);
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      setPredictions(parsed);
    } catch (e) {
      setPredictError("Couldn't generate predictions right now. Please try again.");
    } finally {
      setPredictLoading(false);
    }
  };

  const sendChat = async () => {
    const msg = chatInput.trim();
    if (!msg || chatLoading) return;
    const nextChat = [...chat, { role: "user", content: msg }];
    setChat(nextChat); setChatInput(""); setChatLoading(true);
    try {
      const context = products.map((p) => `${p.name}: qty ${p.quantity}, reorder@${p.reorderPoint}, price ₹${p.price}, supplier ${p.supplier}`).join("\n");
      const system = `You are a helpful, concise inventory assistant for a small business dashboard. Current inventory snapshot:\n${context}\n\nToday's revenue so far: ₹${todaySales}. Low stock items: ${lowStock.map(p => p.name).join(", ") || "none"}.\nAnswer questions about stock, reordering, and sales using this data. Keep answers short and practical.`;
      const apiMessages = nextChat.map((m) => ({ role: m.role, content: m.content }));
      const reply = await callClaude(apiMessages, system);
      setChat((c) => [...c, { role: "assistant", content: reply || "I couldn't generate a response, please try again." }]);
    } catch (e) {
      setChat((c) => [...c, { role: "assistant", content: "Something went wrong reaching the assistant. Please try again." }]);
    } finally {
      setChatLoading(false);
    }
  };

  const NAV = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "inventory", label: "Inventory", icon: Package },
    { id: "history", label: "History", icon: HistoryIcon },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "predict", label: "AI Forecast", icon: Sparkles },
    { id: "chat", label: "Assistant", icon: MessageSquare },
  ];

  if (!loaded) {
    return (
      <div style={{ minHeight: 560 }} className="flex items-center justify-center" >
        <Loader2 className="animate-spin" size={28} style={{ color: "#F2A93B" }} />
      </div>
    );
  }

  return (
    <div style={{ "--ink": "#14181F", "--panel": "#1B212B", "--panel2": "#212836", "--line": "#2C3444", "--amber": "#F2A93B", "--teal": "#3FBFAE", "--red": "#E86A6A", "--text": "#E7EAF0", "--muted": "#8B93A4", fontFamily: "'Inter', ui-sans-serif, system-ui" }}
      className="w-full rounded-xl overflow-hidden" >
      <style>{`
        .ivd-title { font-family: 'Space Grotesk', 'Inter', sans-serif; letter-spacing: -0.01em; }
        .ivd-mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
        .ivd-card { background: var(--panel); border: 1px solid var(--line); }
        .ivd-btn { transition: all .15s ease; }
        .ivd-btn:active { transform: scale(0.97); }
        .ivd-row:hover { background: var(--panel2); }
        .ivd-tab.active { background: var(--panel2); color: var(--text); border-color: var(--amber); }
        .ivd-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .ivd-scroll::-webkit-scrollbar-thumb { background: var(--line); border-radius: 4px; }
        .ivd-pulse { animation: ivdpulse 2s ease-in-out infinite; }
        @keyframes ivdpulse { 0%,100%{opacity:1} 50%{opacity:.4} }
      `}</style>

      <div style={{ background: "var(--ink)", color: "var(--text)" }} className="w-full">
        {/* header */}
        <div style={{ borderBottom: "1px solid var(--line)" }} className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div style={{ background: "var(--amber)" }} className="w-8 h-8 rounded-md flex items-center justify-center">
              <Boxes size={18} color="#14181F" />
            </div>
            <div>
              <div className="ivd-title font-semibold text-[15px] leading-none">StockPulse</div>
              <div style={{ color: "var(--muted)" }} className="text-[11px] mt-0.5">AI Inventory Dashboard</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span style={{ background: "var(--panel2)", color: "var(--teal)", border: "1px solid var(--line)" }} className="text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1.5">
              <span className="ivd-pulse w-1.5 h-1.5 rounded-full" style={{ background: "var(--teal)" }} />
              Live
            </span>
          </div>
        </div>

        {/* nav */}
        <div className="flex gap-1 px-5 pt-3 overflow-x-auto ivd-scroll">
          {NAV.map((n) => {
            const Icon = n.icon;
            return (
              <button key={n.id} onClick={() => setTab(n.id)}
                style={{ border: "1px solid transparent", color: "var(--muted)" }}
                className={`ivd-tab ivd-btn flex items-center gap-1.5 px-3 py-2 rounded-t-md text-[13px] whitespace-nowrap ${tab === n.id ? "active" : ""}`}>
                <Icon size={14} /> {n.label}
              </button>
            );
          })}
        </div>

        <div style={{ borderTop: "1px solid var(--line)" }} className="p-5">

          {tab === "dashboard" && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <KPI icon={Package} label="Total Products" value={products.length} accent="var(--teal)" />
                <KPI icon={AlertTriangle} label="Low Stock" value={lowStock.length} accent="var(--red)" />
                <KPI icon={IndianRupee} label="Today's Sales" value={inr(todaySales)} accent="var(--amber)" />
                <KPI icon={TrendingUp} label="Stock Value" value={inr(totalValue)} accent="var(--teal)" />
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                <div className="ivd-card rounded-lg p-4 md:col-span-2">
                  <div className="text-[13px] font-medium mb-3" style={{ color: "var(--muted)" }}>Revenue — last 14 days</div>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={salesByDay}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} width={40} />
                      <RTooltip contentStyle={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} labelStyle={{ color: "var(--text)" }} formatter={(v) => inr(v)} />
                      <Line type="monotone" dataKey="revenue" stroke="var(--amber)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="ivd-card rounded-lg p-4">
                  <div className="text-[13px] font-medium mb-3" style={{ color: "var(--muted)" }}>Needs attention</div>
                  <div className="flex flex-col gap-2 max-h-[220px] overflow-y-auto ivd-scroll pr-1">
                    {lowStock.length === 0 && <div className="text-[13px]" style={{ color: "var(--muted)" }}>All stock levels are healthy.</div>}
                    {lowStock.map((p) => (
                      <div key={p.id} style={{ border: "1px solid var(--line)" }} className="flex items-center justify-between rounded-md px-2.5 py-2">
                        <div>
                          <div className="text-[13px]">{p.name}</div>
                          <div className="text-[11px]" style={{ color: "var(--red)" }}>{p.quantity} left · reorder at {p.reorderPoint}</div>
                        </div>
                        <button onClick={() => quickAdjust(p, 20)} className="ivd-btn text-[11px] px-2 py-1 rounded-md" style={{ background: "var(--amber)", color: "#14181F" }}>Restock</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "inventory" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div style={{ border: "1px solid var(--line)", background: "var(--panel)" }} className="flex items-center gap-2 px-3 py-2 rounded-md w-full md:w-72">
                  <Search size={14} style={{ color: "var(--muted)" }} />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products, category, supplier"
                    style={{ background: "transparent", color: "var(--text)" }} className="text-[13px] outline-none w-full placeholder:text-[#8B93A4]" />
                </div>
                <button onClick={() => setModal({ mode: "add", product: { name: "", category: "", price: "", quantity: "", reorderPoint: "", supplier: "" } })}
                  style={{ background: "var(--amber)", color: "#14181F" }} className="ivd-btn flex items-center gap-1.5 px-3 py-2 rounded-md text-[13px] font-medium">
                  <Plus size={14} /> Add product
                </button>
              </div>

              <div className="ivd-card rounded-lg overflow-hidden">
                <div className="overflow-x-auto ivd-scroll">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--line)", color: "var(--muted)" }} className="text-left">
                        <th className="px-3 py-2.5 font-medium">Product</th>
                        <th className="px-3 py-2.5 font-medium">Category</th>
                        <th className="px-3 py-2.5 font-medium">Price</th>
                        <th className="px-3 py-2.5 font-medium">Stock</th>
                        <th className="px-3 py-2.5 font-medium">Supplier</th>
                        <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map((p) => {
                        const low = p.quantity <= p.reorderPoint;
                        return (
                          <tr key={p.id} className="ivd-row" style={{ borderBottom: "1px solid var(--line)" }}>
                            <td className="px-3 py-2.5">{p.name}</td>
                            <td className="px-3 py-2.5" style={{ color: "var(--muted)" }}>{p.category}</td>
                            <td className="px-3 py-2.5 ivd-mono">{inr(p.price)}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <button onClick={() => quickAdjust(p, -1)} className="ivd-btn w-5 h-5 rounded flex items-center justify-center" style={{ background: "var(--panel2)" }}>−</button>
                                <span className="ivd-mono" style={{ color: low ? "var(--red)" : "var(--text)" }}>{p.quantity}</span>
                                <button onClick={() => quickAdjust(p, 1)} className="ivd-btn w-5 h-5 rounded flex items-center justify-center" style={{ background: "var(--panel2)" }}>+</button>
                                {low && <span style={{ background: "rgba(232,106,106,0.15)", color: "var(--red)" }} className="text-[10px] px-1.5 py-0.5 rounded-full">Low</span>}
                              </div>
                            </td>
                            <td className="px-3 py-2.5" style={{ color: "var(--muted)" }}>{p.supplier}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex justify-end gap-1.5">
                                <button onClick={() => setModal({ mode: "edit", product: p })} className="ivd-btn w-7 h-7 rounded-md flex items-center justify-center" style={{ background: "var(--panel2)" }}><Pencil size={13} /></button>
                                <button onClick={() => deleteProduct(p)} className="ivd-btn w-7 h-7 rounded-md flex items-center justify-center" style={{ background: "var(--panel2)", color: "var(--red)" }}><Trash2 size={13} /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredProducts.length === 0 && (
                        <tr><td colSpan={6} className="px-3 py-8 text-center" style={{ color: "var(--muted)" }}>No products match your search.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === "history" && (
            <div className="ivd-card rounded-lg overflow-hidden">
              <div className="overflow-x-auto ivd-scroll max-h-[520px]">
                <table className="w-full text-[13px]">
                  <thead style={{ position: "sticky", top: 0, background: "var(--panel)" }}>
                    <tr style={{ borderBottom: "1px solid var(--line)", color: "var(--muted)" }} className="text-left">
                      <th className="px-3 py-2.5 font-medium">Product</th>
                      <th className="px-3 py-2.5 font-medium">Action</th>
                      <th className="px-3 py-2.5 font-medium">Change</th>
                      <th className="px-3 py-2.5 font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 200).map((h) => (
                      <tr key={h.id} className="ivd-row" style={{ borderBottom: "1px solid var(--line)" }}>
                        <td className="px-3 py-2.5">{h.productName}</td>
                        <td className="px-3 py-2.5" style={{ color: "var(--muted)" }}>{h.action}</td>
                        <td className="px-3 py-2.5 ivd-mono flex items-center gap-1" style={{ color: h.delta < 0 ? "var(--red)" : "var(--teal)" }}>
                          {h.delta < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{h.delta > 0 ? `+${h.delta}` : h.delta}
                        </td>
                        <td className="px-3 py-2.5" style={{ color: "var(--muted)" }}>{fmtDate(h.timestamp)}</td>
                      </tr>
                    ))}
                    {history.length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-8 text-center" style={{ color: "var(--muted)" }}>No activity yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "analytics" && (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="ivd-card rounded-lg p-4">
                <div className="text-[13px] font-medium mb-3" style={{ color: "var(--muted)" }}>Revenue trend</div>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={salesByDay}>
                    <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} width={40} />
                    <RTooltip contentStyle={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} formatter={(v) => inr(v)} />
                    <Bar dataKey="revenue" fill="var(--teal)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="ivd-card rounded-lg p-4">
                <div className="text-[13px] font-medium mb-3" style={{ color: "var(--muted)" }}>Stock by category</div>
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={categoryBreakdown} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                      {categoryBreakdown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <RTooltip contentStyle={{ background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex flex-wrap gap-2 mt-2">
                  {categoryBreakdown.map((c, i) => (
                    <span key={c.name} className="text-[11px] flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                      <span className="w-2 h-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{c.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "predict" && (
            <div className="flex flex-col gap-4">
              <div className="ivd-card rounded-lg p-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-[14px] font-medium flex items-center gap-1.5"><Sparkles size={15} style={{ color: "var(--amber)" }} /> AI demand forecast</div>
                  <div className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>Analyzes current stock and 14-day sales to predict 7-day demand.</div>
                </div>
                <button onClick={runPrediction} disabled={predictLoading}
                  style={{ background: "var(--amber)", color: "#14181F" }} className="ivd-btn flex items-center gap-1.5 px-3.5 py-2 rounded-md text-[13px] font-medium disabled:opacity-60">
                  {predictLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
                  {predictLoading ? "Analyzing…" : predictions ? "Re-run forecast" : "Run forecast"}
                </button>
              </div>

              {predictError && <div style={{ color: "var(--red)" }} className="text-[13px]">{predictError}</div>}

              {predictions && (
                <div className="grid md:grid-cols-2 gap-3">
                  {predictions.map((pr) => (
                    <div key={pr.productId} className="ivd-card rounded-lg p-4 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <div className="text-[13px] font-medium">{pr.productName}</div>
                        <span style={{
                          background: pr.confidence === "High" ? "rgba(63,191,174,0.15)" : pr.confidence === "Low" ? "rgba(232,106,106,0.15)" : "rgba(242,169,59,0.15)",
                          color: pr.confidence === "High" ? "var(--teal)" : pr.confidence === "Low" ? "var(--red)" : "var(--amber)"
                        }} className="text-[10px] px-2 py-0.5 rounded-full">{pr.confidence} confidence</span>
                      </div>
                      <div className="text-[22px] ivd-mono">{pr.expectedDemand7d} <span className="text-[12px]" style={{ color: "var(--muted)" }}>units / 7 days</span></div>
                      <div className="text-[12px]" style={{ color: "var(--muted)" }}>{pr.recommendation}</div>
                    </div>
                  ))}
                </div>
              )}

              {!predictions && !predictLoading && !predictError && (
                <div className="text-[13px] text-center py-8" style={{ color: "var(--muted)" }}>Run a forecast to see AI-generated demand predictions per product.</div>
              )}
            </div>
          )}

          {tab === "chat" && (
            <div className="ivd-card rounded-lg flex flex-col" style={{ height: 480 }}>
              <div className="flex-1 overflow-y-auto ivd-scroll p-4 flex flex-col gap-3">
                {chat.map((m, i) => (
                  <div key={i} className={`max-w-[80%] px-3 py-2 rounded-lg text-[13px] leading-relaxed ${m.role === "user" ? "self-end" : "self-start"}`}
                    style={{ background: m.role === "user" ? "var(--amber)" : "var(--panel2)", color: m.role === "user" ? "#14181F" : "var(--text)", whiteSpace: "pre-wrap" }}>
                    {m.content}
                  </div>
                ))}
                {chatLoading && (
                  <div className="self-start px-3 py-2 rounded-lg text-[13px]" style={{ background: "var(--panel2)" }}>
                    <Loader2 size={14} className="animate-spin" />
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
              <div style={{ borderTop: "1px solid var(--line)" }} className="flex items-center gap-2 p-3">
                <input value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") sendChat(); }}
                  placeholder="Ask about stock, reorders, or sales…"
                  style={{ background: "var(--panel2)", color: "var(--text)", border: "1px solid var(--line)" }}
                  className="flex-1 text-[13px] px-3 py-2 rounded-md outline-none placeholder:text-[#8B93A4]" />
                <button onClick={sendChat} disabled={chatLoading} style={{ background: "var(--amber)", color: "#14181F" }} className="ivd-btn w-9 h-9 rounded-md flex items-center justify-center disabled:opacity-60">
                  <Send size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {modal && (
        <ProductModal modal={modal} onClose={() => setModal(null)} onSave={saveProduct} />
      )}
    </div>
  );
}

function KPI({ icon: Icon, label, value, accent }) {
  return (
    <div className="ivd-card rounded-lg p-3.5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span style={{ color: "var(--muted)" }} className="text-[11px]">{label}</span>
        <Icon size={14} style={{ color: accent }} />
      </div>
      <div className="ivd-title text-[20px] font-semibold">{value}</div>
    </div>
  );
}

function ProductModal({ modal, onClose, onSave }) {
  const [form, setForm] = useState(modal.product);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.name && form.category && form.price !== "" && form.quantity !== "" && form.reorderPoint !== "" && form.supplier;

  return (
    <div style={{ background: "rgba(0,0,0,0.6)" }} className="fixed inset-0 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--panel)", border: "1px solid var(--line)", color: "var(--text)" }} className="w-full max-w-md rounded-xl p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="ivd-title text-[15px] font-semibold">{modal.mode === "add" ? "Add product" : "Edit product"}</div>
          <button onClick={onClose} style={{ color: "var(--muted)" }}><X size={16} /></button>
        </div>
        <Field label="Name"><input value={form.name} onChange={(e) => set("name", e.target.value)} style={inputStyle} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category"><input value={form.category} onChange={(e) => set("category", e.target.value)} style={inputStyle} /></Field>
          <Field label="Supplier"><input value={form.supplier} onChange={(e) => set("supplier", e.target.value)} style={inputStyle} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Price (₹)"><input type="number" value={form.price} onChange={(e) => set("price", e.target.value)} style={inputStyle} /></Field>
          <Field label="Quantity"><input type="number" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} style={inputStyle} /></Field>
          <Field label="Reorder at"><input type="number" value={form.reorderPoint} onChange={(e) => set("reorderPoint", e.target.value)} style={inputStyle} /></Field>
        </div>
        <button disabled={!valid} onClick={() => onSave(form, modal.mode)}
          style={{ background: "var(--amber)", color: "#14181F" }} className="ivd-btn mt-1 px-3 py-2 rounded-md text-[13px] font-medium disabled:opacity-50">
          {modal.mode === "add" ? "Add product" : "Save changes"}
        </button>
      </div>
    </div>
  );
}

const inputStyle = { background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--text)", borderRadius: 6, padding: "8px 10px", fontSize: 13, width: "100%", outline: "none" };

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1 text-[12px]" style={{ color: "var(--muted)" }}>
      {label}
      {children}
    </label>
  );
}
