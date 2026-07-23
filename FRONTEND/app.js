// app.js
// Talks to the backend (API_URL, set in config.js) to load and change
// data. No data is stored in the browser — everything lives in the
// database on your EC2 server.

let products = [];

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function escHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2500);
}

function showError(msg) {
  const b = document.getElementById("errorBanner");
  b.textContent = msg;
  b.classList.add("show");
}
function clearError() {
  document.getElementById("errorBanner").classList.remove("show");
}

async function api(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

// ------------------------------------------------------------------
// Load & render products
// ------------------------------------------------------------------
async function loadProducts() {
  try {
    products = await api("/products");
    clearError();
    renderProducts();
    renderKpis();
  } catch (err) {
    showError(`Can't reach the backend at ${API_URL}. Check that your server is running and the IP in config.js is correct.`);
    console.error(err);
  }
}

function statusFor(p) {
  if (p.stock === 0) return { label: "Out of stock", cls: "pill-danger" };
  if (p.stock <= p.min_stock) return { label: "Low stock", cls: "pill-warning" };
  return { label: "In stock", cls: "pill-success" };
}

function renderProducts() {
  const body = document.getElementById("productsBody");
  const empty = document.getElementById("productsEmpty");
  if (products.length === 0) {
    body.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  body.innerHTML = products.map((p) => {
    const s = statusFor(p);
    return `<tr>
      <td>${escHtml(p.name)}</td>
      <td>${escHtml(p.category)}</td>
      <td>${escHtml(p.sku)}</td>
      <td>${p.stock}</td>
      <td>₹${Number(p.price).toLocaleString()}</td>
      <td><span class="pill ${s.cls}">${s.label}</span></td>
      <td class="row-actions">
        <button title="Edit" onclick="openEditModal(${p.id})">✏️</button>
        <button title="Delete" onclick="deleteProduct(${p.id})">🗑️</button>
      </td>
    </tr>`;
  }).join("");
}

function renderKpis() {
  document.getElementById("kpiTotal").textContent = products.length;
  document.getElementById("kpiOut").textContent = products.filter(p => p.stock === 0).length;
  document.getElementById("kpiLow").textContent = products.filter(p => p.stock > 0 && p.stock <= p.min_stock).length;
  const value = products.reduce((sum, p) => sum + Number(p.price) * p.stock, 0);
  document.getElementById("kpiValue").textContent = `₹${value.toLocaleString()}`;
}

// ------------------------------------------------------------------
// Add / Edit modal
// ------------------------------------------------------------------
const overlay = document.getElementById("modalOverlay");
const form = document.getElementById("productForm");

document.getElementById("openAddBtn").onclick = () => openAddModal();
document.getElementById("cancelModalBtn").onclick = () => overlay.classList.remove("open");

function openAddModal() {
  form.reset();
  document.getElementById("productId").value = "";
  document.getElementById("modalTitle").textContent = "Add Product";
  overlay.classList.add("open");
}

function openEditModal(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  document.getElementById("productId").value = p.id;
  document.getElementById("fName").value = p.name;
  document.getElementById("fCategory").value = p.category;
  document.getElementById("fSku").value = p.sku;
  document.getElementById("fStock").value = p.stock;
  document.getElementById("fMin").value = p.min_stock;
  document.getElementById("fMax").value = p.max_stock;
  document.getElementById("fPrice").value = p.price;
  document.getElementById("fSales").value = p.sales;
  document.getElementById("fSupplier").value = p.supplier || "";
  document.getElementById("modalTitle").textContent = "Edit Product";
  overlay.classList.add("open");
}

form.onsubmit = async (e) => {
  e.preventDefault();
  const id = document.getElementById("productId").value;
  const payload = {
    name: document.getElementById("fName").value,
    category: document.getElementById("fCategory").value,
    sku: document.getElementById("fSku").value,
    stock: Number(document.getElementById("fStock").value),
    min_stock: Number(document.getElementById("fMin").value),
    max_stock: Number(document.getElementById("fMax").value),
    price: Number(document.getElementById("fPrice").value),
    sales: Number(document.getElementById("fSales").value),
    supplier: document.getElementById("fSupplier").value,
  };

  try {
    if (id) {
      await api(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Product updated");
    } else {
      await api("/products", { method: "POST", body: JSON.stringify(payload) });
      showToast("Product added");
    }
    overlay.classList.remove("open");
    await loadProducts();
    await loadHistory();
  } catch (err) {
    alert(err.message);
  }
};

async function deleteProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!p || !confirm(`Delete "${p.name}"?`)) return;
  try {
    await api(`/products/${id}`, { method: "DELETE" });
    showToast("Product deleted");
    await loadProducts();
    await loadHistory();
  } catch (err) {
    alert(err.message);
  }
}

// ------------------------------------------------------------------
// History
// ------------------------------------------------------------------
async function loadHistory() {
  try {
    const history = await api("/history");
    const list = document.getElementById("historyList");
    const empty = document.getElementById("historyEmpty");
    if (history.length === 0) {
      list.innerHTML = "";
      empty.style.display = "block";
      return;
    }
    empty.style.display = "none";
    const icons = { add: "➕", edit: "✏️", delete: "🗑️", sale: "💰" };
    list.innerHTML = history.map((h) => {
      const d = new Date(h.created_at);
      return `<div class="hist-item">
        <div>${icons[h.action_type] || "📋"}</div>
        <div>
          <div>${escHtml(h.description)}</div>
          <div class="hist-time">${d.toLocaleDateString()} at ${d.toLocaleTimeString()}</div>
        </div>
      </div>`;
    }).join("");
  } catch (err) {
    console.error(err);
  }
}

// ------------------------------------------------------------------
// AI Chat
// ------------------------------------------------------------------
const chatLog = document.getElementById("chatLog");
const chatInput = document.getElementById("chatInput");

function addChatMsg(text, who) {
  const div = document.createElement("div");
  div.className = `chat-msg ${who}`;
  div.textContent = text;
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

async function sendChat() {
  const message = chatInput.value.trim();
  if (!message) return;
  addChatMsg(message, "user");
  chatInput.value = "";
  addChatMsg("Thinking…", "ai");
  const thinkingEl = chatLog.lastChild;

  try {
    const { answer } = await api("/chat", { method: "POST", body: JSON.stringify({ message }) });
    thinkingEl.textContent = answer;
  } catch (err) {
    thinkingEl.textContent = `Sorry, something went wrong: ${err.message}`;
  }
}

document.getElementById("chatSendBtn").onclick = sendChat;
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendChat();
});

// ------------------------------------------------------------------
// Boot
// ------------------------------------------------------------------
loadProducts();
loadHistory();
