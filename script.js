const PACKAGE_PRICES = [0, 10000, 19000, 25000];
const SUPABASE_URL = "https://sxrowjjlfjxrurfwbtne.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_Fh3FHi9vTNw3SSFNiiqpjQ_rWFInckC";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
);

let data = {
  stock: { thai: 38, matcha: 37 },
  cost: { thai: null, matcha: null },
  transactions: [],
};

let appReady = false;
let activeReceipt = null;
let activeReceiptBlob = null;

// =====================================================
// HARGA PAKET
// =====================================================

const packagePriceText = PACKAGE_PRICES.slice(1)
  .map((price, index) => `${index + 1} pcs = ${money(price)}`)
  .join(" · ");

document.querySelectorAll("[data-package-prices]").forEach((element) => {
  element.textContent = packagePriceText;
});

// =====================================================
// DATABASE SUPABASE
// =====================================================

async function loadData() {
  const { data: products, error: productError } = await supabaseClient
    .from("products")
    .select("*");

  if (productError) throw productError;

  const { data: transactions, error: transactionError } = await supabaseClient
    .from("transactions")
    .select("*")
    .order("created_at", { ascending: false });

  if (transactionError) throw transactionError;

  for (const product of products || []) {
    data.stock[product.product_key] = Number(product.initial_stock) || 0;

    data.cost[product.product_key] =
      product.unit_cost == null ? null : Number(product.unit_cost);
  }

  data.transactions = (transactions || []).map((row) => {
    // Mendukung transaksi lama maupun transaksi dua varian.
    const qtyThai =
      row.qty_thai != null
        ? Number(row.qty_thai)
        : row.product_key === "thai"
          ? Number(row.qty)
          : 0;

    const qtyMatcha =
      row.qty_matcha != null
        ? Number(row.qty_matcha)
        : row.product_key === "matcha"
          ? Number(row.qty)
          : 0;

    return {
      id: row.id,
      date: row.created_at,
      qtyThai,
      qtyMatcha,
      qty: qtyThai + qtyMatcha,
      baseUnitPrice: Number(row.unit_price ?? PACKAGE_PRICES[1]),
      total: Number(row.total),
      payment: row.payment,
      paid: Number(row.paid),
      customer: "",
      phone: "",
    };
  });
}

async function save() {
  await loadData();
  renderAll();
}

async function enterApp() {
  try {
    await loadData();
    renderAll();
    document.body.classList.remove("app-locked");
    appReady = true;
  } catch (error) {
    console.error(error);
    document.getElementById("login-error").textContent =
      "Gagal mengambil data. Periksa koneksi dan pengaturan database Supabase.";
  }
}

// =====================================================
// LOGIN DAN LOGOUT
// =====================================================

document
  .getElementById("login-form")
  .addEventListener("submit", async (event) => {
    event.preventDefault();

    const button = document.getElementById("login-submit");
    const errorBox = document.getElementById("login-error");

    button.disabled = true;
    button.textContent = "Memeriksa akun...";
    errorBox.textContent = "";

    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;

    const { error } = await supabaseClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      errorBox.textContent =
        "Email atau password tidak sesuai. Periksa kembali lalu coba lagi.";
      button.disabled = false;
      button.textContent = "Masuk ke Dashboard";
      return;
    }

    button.textContent = "Memuat data...";
    await enterApp();

    button.disabled = false;
    button.textContent = "Masuk ke Dashboard";
  });

document.getElementById("logout-button").addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  document.body.classList.add("app-locked");
  appReady = false;
  document.getElementById("login-password").value = "";
});

(async function checkExistingSession() {
  const { data: sessionData, error } = await supabaseClient.auth.getSession();

  if (!error && sessionData.session) {
    await enterApp();
  }
})();

// =====================================================
// FUNGSI BANTU
// =====================================================

function money(n) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

function validQuantity(qty) {
  return Number.isSafeInteger(qty) && qty >= 0;
}

function basketTotal(qty) {
  const packageSize = PACKAGE_PRICES.length - 1;
  return (
    Math.floor(qty / packageSize) * PACKAGE_PRICES[packageSize] +
    PACKAGE_PRICES[qty % packageSize]
  );
}

function packageDiscount(transaction) {
  return Math.max(
    0,
    transaction.qty * transaction.baseUnitPrice - transaction.total,
  );
}

function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}

function sold(key) {
  return data.transactions.reduce(
    (total, t) => total + (key === "thai" ? t.qtyThai : t.qtyMatcha),
    0,
  );
}

function revenue() {
  return data.transactions.reduce((a, t) => a + t.total, 0);
}

function revenueByProduct() {
  const amounts = { thai: 0, matcha: 0 };

  for (const transaction of data.transactions) {
    if (!transaction.qty) continue;

    const thaiShare = Math.round(
      (transaction.total * transaction.qtyThai) / transaction.qty,
    );
    amounts.thai += thaiShare;
    amounts.matcha += transaction.total - thaiShare;
  }

  return amounts;
}

function costTotal() {
  return ["thai", "matcha"].reduce(
    (a, k) => a + sold(k) * (Number(data.cost[k]) || 0),
    0,
  );
}

function profitKnown() {
  return data.cost.thai !== null && data.cost.matcha !== null;
}

function profit() {
  return revenue() - costTotal();
}

function fmtDate(d) {
  return new Date(d).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function remaining(k) {
  return Math.max(0, Number(data.stock[k] || 0) - sold(k));
}

function productSummary(t) {
  const products = [];

  if (t.qtyThai > 0) {
    products.push(`Thai Tea (${t.qtyThai} cup)`);
  }

  if (t.qtyMatcha > 0) {
    products.push(`Matcha (${t.qtyMatcha} cup)`);
  }

  return products.join(" + ");
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2400);
}

// =====================================================
// DASHBOARD
// =====================================================

function renderAll() {
  renderDashboard();
  renderTransactions();
  renderStock();
  renderReports();
}

function renderDashboard() {
  const total = sold("thai") + sold("matcha");
  const pct = Math.min(100, (total / 75) * 100);

  document.getElementById("stat-revenue").textContent = money(revenue());
  document.getElementById("stat-count").textContent = data.transactions.length;
  document.getElementById("stat-sold").innerHTML = `${total} <i>cup</i>`;

  document.getElementById("stat-profit").textContent = profitKnown()
    ? money(profit())
    : "—";

  document.getElementById("profit-note").textContent = !profitKnown()
    ? "Lengkapi modal per cup di menu Laporan"
    : "Omzet dikurangi modal produksi";

  document.getElementById("thai-count").textContent =
    `${sold("thai")} / ${data.stock.thai}`;

  document.getElementById("matcha-count").textContent =
    `${sold("matcha")} / ${data.stock.matcha}`;

  document.getElementById("thai-progress").style.width =
    Math.min(100, (sold("thai") / Math.max(1, data.stock.thai)) * 100) + "%";

  document.getElementById("matcha-progress").style.width =
    Math.min(100, (sold("matcha") / Math.max(1, data.stock.matcha)) * 100) +
    "%";

  document.getElementById("target-percent").textContent = Math.round(pct) + "%";

  document.getElementById("total-progress").style.width = pct + "%";

  const recent = [...data.transactions].reverse().slice(0, 5);

  document.getElementById("recent-body").innerHTML = recent
    .map(rowHTML)
    .join("");

  document.getElementById("recent-empty").style.display = recent.length
    ? "none"
    : "block";
}

// =====================================================
// TABEL TRANSAKSI
// =====================================================

function rowHTML(t) {
  return `
    <tr>
      <td class="id-cell">${esc(t.id)}</td>
      <td>${fmtDate(t.date)}</td>
      <td class="product-cell">${esc(productSummary(t))}</td>
      <td>${t.qty} cup</td>
      <td><b>${money(t.total)}</b></td>
      <td><span class="payment-pill">${esc(t.payment)}</span></td>
      <td>
        <button class="action-btn" data-receipt="${esc(t.id)}">Struk</button>
        <button class="action-btn delete" data-delete="${esc(t.id)}">Hapus</button>
      </td>
    </tr>
  `;
}

function renderTransactions() {
  const q = document.getElementById("search-transactions").value.toLowerCase();

  const p = document.getElementById("payment-filter").value;

  const rows = [...data.transactions]
    .reverse()
    .filter(
      (t) =>
        (!p || t.payment === p) &&
        `${t.id} ${productSummary(t)} ${t.customer || ""}`
          .toLowerCase()
          .includes(q),
    );

  document.getElementById("transactions-body").innerHTML = rows
    .map(rowHTML)
    .join("");

  document.getElementById("transactions-empty").style.display = rows.length
    ? "none"
    : "block";
}

// =====================================================
// STOK PRODUK
// =====================================================

function renderStock() {
  for (const k of ["thai", "matcha"]) {
    const s = sold(k);
    const r = remaining(k);
    const initial = Number(data.stock[k] || 0);

    document.getElementById(k + "-initial").textContent = initial;
    document.getElementById(k + "-sold").textContent = s;
    document.getElementById(k + "-remaining").textContent = r;

    document.getElementById(k + "-stock-progress").style.width =
      Math.min(100, (s / Math.max(1, initial)) * 100) + "%";

    document.getElementById(k + "-status").textContent =
      r === 0 ? "Stok habis" : r <= 5 ? "Stok hampir habis" : "Stok tersedia";
  }
}

// =====================================================
// LAPORAN
// =====================================================

function renderReports() {
  document.getElementById("report-revenue").textContent = money(revenue());
  document.getElementById("report-cost").textContent = money(costTotal());

  document.getElementById("report-profit").textContent = profitKnown()
    ? money(profit())
    : "Belum dihitung";

  document.getElementById("thai-cost").value = data.cost.thai ?? "";

  document.getElementById("matcha-cost").value = data.cost.matcha ?? "";

  const productRevenue = revenueByProduct();
  document.getElementById("report-body").innerHTML = ["thai", "matcha"]
    .map((k) => {
      const q = sold(k);
      const om = productRevenue[k];
      const mo = q * (Number(data.cost[k]) || 0);

      return `
          <tr>
            <td class="product-cell">
              ${k === "thai" ? "Thai Tea Cream Cheese" : "Matcha Cream Cheese"}
            </td>
            <td>${q} cup</td>
            <td>${money(om)}</td>
            <td>${data.cost[k] == null ? "Belum diisi" : money(mo)}</td>
            <td>${data.cost[k] == null ? "—" : money(om - mo)}</td>
          </tr>
        `;
    })
    .join("");
}

// =====================================================
// NAVIGASI HALAMAN
// =====================================================

function showPage(name) {
  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.toggle("active", p.id === "page-" + name));

  document
    .querySelectorAll(".nav-link")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === name));

  const titles = {
    dashboard: ["Dashboard Penjualan", "OVERVIEW"],
    transactions: ["Riwayat Transaksi", "TRANSACTIONS"],
    stock: ["Stok Produk", "INVENTORY"],
    reports: ["Laporan Penjualan", "REPORTS"],
  };

  document.getElementById("page-title").textContent = titles[name][0];
  document.getElementById("crumb").textContent = titles[name][1];
}

function openModal(id) {
  document.getElementById(id).classList.add("show");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("show");
}

// =====================================================
// FORM TRANSAKSI DUA VARIAN
// =====================================================

function updateTotal() {
  const qtyThai = Number(document.getElementById("qty-thai").value);
  const qtyMatcha = Number(document.getElementById("qty-matcha").value);
  const total =
    validQuantity(qtyThai) && validQuantity(qtyMatcha)
      ? basketTotal(qtyThai + qtyMatcha)
      : null;
  const paid = Number(document.getElementById("amount-paid").value) || 0;

  document.getElementById("order-total").textContent =
    total === null ? "—" : money(total);
  document.getElementById("change-due").textContent =
    total === null ? "—" : money(Math.max(0, paid - total));
}

function newTransaction(product) {
  document.getElementById("transaction-form").reset();

  document.getElementById("qty-thai").value = product === "thai" ? 1 : 0;

  document.getElementById("qty-matcha").value = product === "matcha" ? 1 : 0;

  document.getElementById("form-error").textContent = "";

  updateTotal();
  openModal("transaction-modal");
}

document
  .querySelectorAll(".nav-link")
  .forEach((b) => b.addEventListener("click", () => showPage(b.dataset.page)));

document.getElementById("quick-add").onclick = () => newTransaction();

document.getElementById("add-transaction").onclick = () => newTransaction();

document.querySelectorAll("[data-quick]").forEach((b) => {
  b.onclick = () => newTransaction(b.dataset.quick);
});

document.getElementById("all-transactions").onclick = document.getElementById(
  "see-all",
).onclick = () => showPage("transactions");

document.querySelectorAll("[data-close]").forEach((b) => {
  b.onclick = () => closeModal(b.dataset.close);
});

document.querySelectorAll(".modal-backdrop").forEach((b) =>
  b.addEventListener("click", (e) => {
    if (e.target === b) b.classList.remove("show");
  }),
);

for (const id of ["qty-thai", "qty-matcha", "amount-paid"]) {
  document.getElementById(id).addEventListener("input", updateTotal);
}

// Simpan transaksi.
document
  .getElementById("transaction-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();

    const qtyThai = Number(document.getElementById("qty-thai").value);

    const qtyMatcha = Number(document.getElementById("qty-matcha").value);

    const qty = qtyThai + qtyMatcha;

    const paid = Number(document.getElementById("amount-paid").value) || 0;

    const err = document.getElementById("form-error");

    if (!validQuantity(qtyThai) || !validQuantity(qtyMatcha)) {
      err.textContent =
        "Jumlah masing-masing produk harus berupa bilangan bulat 0 atau lebih.";
      return;
    }

    if (qty < 1) {
      err.textContent =
        "Masukkan jumlah minimal satu cup dari salah satu varian.";
      return;
    }

    if (qtyThai > remaining("thai")) {
      err.textContent = `Stok Thai Tea tidak cukup. Sisa stok ${remaining("thai")} cup.`;
      return;
    }

    if (qtyMatcha > remaining("matcha")) {
      err.textContent = `Stok Matcha tidak cukup. Sisa stok ${remaining("matcha")} cup.`;
      return;
    }

    const total = basketTotal(qty);

    if (paid > 0 && paid < total) {
      err.textContent = "Uang diterima kurang dari total pembayaran.";
      return;
    }

    const t = {
      id: "CC-" + Date.now().toString().slice(-8),
      date: new Date().toISOString(),
      customer: document.getElementById("customer-name").value.trim(),
      phone: document.getElementById("customer-phone").value.trim(),
      qtyThai,
      qtyMatcha,
      qty,
      baseUnitPrice: PACKAGE_PRICES[1],
      total,
      payment: document.getElementById("payment").value,
      paid: paid || total,
    };

    const { error } = await supabaseClient.from("transactions").insert({
      id: t.id,
      product_key: qtyThai > 0 ? "thai" : "matcha",
      qty,
      qty_thai: qtyThai,
      qty_matcha: qtyMatcha,
      unit_price: t.baseUnitPrice,
      total,
      payment: t.payment,
      paid: t.paid,
    });

    if (error) {
      console.error(error);
      err.textContent =
        "Transaksi gagal disimpan. Periksa koneksi internet lalu coba lagi.";
      return;
    }

    await save();

    closeModal("transaction-modal");
    toast("Transaksi berhasil disimpan ke database.");
    showReceipt(t);
  });

// =====================================================
// PENCARIAN DAN FILTER
// =====================================================

document
  .getElementById("search-transactions")
  .addEventListener("input", renderTransactions);

document
  .getElementById("payment-filter")
  .addEventListener("change", renderTransactions);

// =====================================================
// HAPUS TRANSAKSI DAN CETAK STRUK
// =====================================================

document.addEventListener("click", async (e) => {
  const del = e.target.closest("[data-delete]");
  const rec = e.target.closest("[data-receipt]");

  if (del) {
    const t = data.transactions.find((x) => x.id === del.dataset.delete);

    if (t && confirm("Hapus transaksi " + t.id + "? Stok akan dikembalikan.")) {
      const { error } = await supabaseClient
        .from("transactions")
        .delete()
        .eq("id", t.id);

      if (error) {
        toast("Transaksi gagal dihapus.");
        return;
      }

      await save();
      toast("Transaksi dihapus.");
    }
  }

  if (rec) {
    const t = data.transactions.find((x) => x.id === rec.dataset.receipt);

    if (t) showReceipt(t);
  }
});

// =====================================================
// DESAIN STRUK
// =====================================================

function receiptSvg(t) {
  const date = fmtDate(t.date);
  const change = Math.max(0, t.paid - t.total);

  const lines = [
    ["ID Transaksi", t.id],
    ["Tanggal", date],
    ["Pelanggan", t.customer || "-"],
    ["Thai Tea", `${t.qtyThai} cup`],
    ["Matcha", `${t.qtyMatcha} cup`],
    ["Total jumlah", `${t.qty} cup`],
    ["Diskon paket", money(packageDiscount(t))],
    ["Total", money(t.total)],
    ["Pembayaran", t.payment],
    ["Dibayar", money(t.paid)],
    ["Kembalian", money(change)],
  ];

  const escXml = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");

  const y = 350;

  const rows = lines
    .map(([a, b], i) => {
      const yy = y + i * 68;

      return `
        <text x="70" y="${yy}" class="label">${escXml(a)}</text>
        <text x="730" y="${yy}" class="value" text-anchor="end">${escXml(b)}</text>
      `;
    })
    .join("");

  return `
    <svg xmlns="http://www.w3.org/2000/svg"
      width="800" height="1250" viewBox="0 0 800 1250">

      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#fbf8ff"/>
          <stop offset="1" stop-color="#f2edff"/>
        </linearGradient>
      </defs>

      <rect width="800" height="1250" rx="34" fill="url(#bg)"/>
      <rect x="28" y="28" width="744" height="1194" rx="28"
        fill="#fff" stroke="#e9e0f5" stroke-width="3"/>

      <circle cx="400" cy="125" r="52" fill="#eee7fb"/>
      <text x="400" y="145" text-anchor="middle"
        font-size="58" fill="#8870c7">☁</text>

      <text x="400" y="225" text-anchor="middle"
        font-family="Arial" font-size="42" font-weight="700"
        fill="#332b45">CLOUDY CHEESE</text>

      <text x="400" y="270" text-anchor="middle"
        font-family="Arial" font-size="22"
        fill="#8870c7">Creamy Clouds in Every Sip</text>

      <text x="400" y="310" text-anchor="middle"
        font-family="Arial" font-size="18" fill="#777">
        Campus Bazaar · 2 Desember 2026
      </text>

      <path d="M70 325 H730" stroke="#ddd3eb"
        stroke-width="2" stroke-dasharray="8 8"/>

      ${rows}

      <path d="M70 1110 H730" stroke="#ddd3eb"
        stroke-width="2" stroke-dasharray="8 8"/>

      <text x="400" y="1160" text-anchor="middle"
        font-family="Arial" font-size="23" font-weight="700"
        fill="#8870c7">Terima kasih telah membeli!</text>

      <text x="400" y="1190" text-anchor="middle"
        font-family="Arial" font-size="17" fill="#777">
        Semoga harimu se-creamy Cloudy Cheese ☁
      </text>

      <style>
        .label { font:20px Arial; fill:#777 }
        .value { font:bold 20px Arial; fill:#302941 }
      </style>
    </svg>
  `;
}

function makeReceiptBlob(t) {
  return new Promise((resolve, reject) => {
    const svg = receiptSvg(t);

    const url = URL.createObjectURL(
      new Blob([svg], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );

    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement("canvas");

      canvas.width = 800;
      canvas.height = 1250;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);

      URL.revokeObjectURL(url);

      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar"))),
        "image/png",
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gagal memuat desain struk"));
    };

    img.src = url;
  });
}

async function showReceipt(t) {
  activeReceipt = t;

  document.getElementById("receipt-preview").src = "";

  document.getElementById("receipt-hint").textContent =
    "Menyiapkan gambar struk...";

  openModal("receipt-modal");

  try {
    activeReceiptBlob = await makeReceiptBlob(t);

    const url = URL.createObjectURL(activeReceiptBlob);

    document.getElementById("receipt-preview").src = url;

    document.getElementById("receipt-hint").textContent =
      "Simpan gambar, atau bagikan melalui menu berbagi perangkat dan pilih WhatsApp.";
  } catch (err) {
    console.error(err);

    document.getElementById("receipt-hint").textContent =
      "Gambar struk gagal dibuat. Coba muat ulang halaman.";

    toast("Gagal membuat gambar struk.");
  }
}

function downloadReceipt() {
  if (!activeReceiptBlob || !activeReceipt) return;

  const url = URL.createObjectURL(activeReceiptBlob);
  const a = document.createElement("a");

  a.href = url;
  a.download = `Struk_${activeReceipt.id}.png`;
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById("download-receipt").onclick = downloadReceipt;

document.getElementById("share-receipt").onclick = async () => {
  if (!activeReceiptBlob || !activeReceipt) {
    toast("Gambar struk belum siap.");
    return;
  }

  const file = new File([activeReceiptBlob], `Struk_${activeReceipt.id}.png`, {
    type: "image/png",
  });

  if (
    navigator.canShare &&
    navigator.canShare({ files: [file] }) &&
    navigator.share
  ) {
    try {
      await navigator.share({
        files: [file],
        title: "Struk Cloudy Cheese",
        text: `Struk transaksi ${activeReceipt.id} - Cloudy Cheese`,
      });
    } catch (e) {
      if (e.name !== "AbortError") {
        toast("Tidak dapat membuka menu berbagi.");
      }
    }
  } else {
    downloadReceipt();

    document.getElementById("receipt-hint").textContent =
      "Gambar struk sudah diunduh. Buka WhatsApp dan lampirkan gambar tersebut secara manual.";
  }
};

// =====================================================
// EDIT STOK
// =====================================================

document.getElementById("edit-stock").onclick = () => {
  document.getElementById("stock-thai").value = data.stock.thai;
  document.getElementById("stock-matcha").value = data.stock.matcha;
  document.getElementById("stock-error").textContent = "";

  openModal("stock-modal");
};

document.getElementById("stock-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const a = Number(document.getElementById("stock-thai").value);

  const b = Number(document.getElementById("stock-matcha").value);

  const err = document.getElementById("stock-error");

  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    a < sold("thai") ||
    b < sold("matcha")
  ) {
    err.textContent =
      "Stok awal tidak boleh lebih kecil dari jumlah yang sudah terjual.";
    return;
  }

  const results = await Promise.all([
    supabaseClient
      .from("products")
      .update({ initial_stock: a })
      .eq("product_key", "thai"),

    supabaseClient
      .from("products")
      .update({ initial_stock: b })
      .eq("product_key", "matcha"),
  ]);

  const failed = results.find((result) => result.error);

  if (failed) {
    console.error(failed.error);
    err.textContent = "Stok gagal diperbarui. Coba lagi.";
    return;
  }

  await save();
  closeModal("stock-modal");
  toast("Stok awal diperbarui.");
});

// =====================================================
// SIMPAN MODAL PRODUK
// =====================================================

document.getElementById("save-cost").onclick = async () => {
  const a = document.getElementById("thai-cost").value;
  const b = document.getElementById("matcha-cost").value;

  if (a === "" || b === "" || Number(a) < 0 || Number(b) < 0) {
    toast("Isi modal kedua produk dengan angka 0 atau lebih.");
    return;
  }

  const results = await Promise.all([
    supabaseClient
      .from("products")
      .update({ unit_cost: Number(a) })
      .eq("product_key", "thai"),

    supabaseClient
      .from("products")
      .update({ unit_cost: Number(b) })
      .eq("product_key", "matcha"),
  ]);

  const failed = results.find((result) => result.error);

  if (failed) {
    console.error(failed.error);
    toast("Modal produk gagal disimpan.");
    return;
  }

  await save();
  toast("Modal produk berhasil disimpan.");
};

// =====================================================
// EKSPOR CSV
// =====================================================

function csvDownload(filename, rows) {
  const csv = rows
    .map((r) =>
      r.map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(";"),
    )
    .join("\n");

  const blob = new Blob(["\ufeff" + csv], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = filename;
  a.click();

  URL.revokeObjectURL(url);
}

document.getElementById("export-transactions").onclick = () => {
  const rows = [
    [
      "ID",
      "Tanggal",
      "Pelanggan",
      "Jumlah Thai Tea",
      "Jumlah Matcha",
      "Total Cup",
      "Harga Satuan Dasar",
      "Diskon Paket",
      "Total",
      "Metode Pembayaran",
    ],

    ...data.transactions.map((t) => [
      t.id,
      fmtDate(t.date),
      t.customer,
      t.qtyThai,
      t.qtyMatcha,
      t.qty,
      t.baseUnitPrice,
      packageDiscount(t),
      t.total,
      t.payment,
    ]),
  ];

  csvDownload("CloudyCheese_Riwayat_Transaksi.csv", rows);
};

document.getElementById("export-report").onclick = () => {
  const productRevenue = revenueByProduct();
  const rows = [
    ["Laporan Cloudy Cheese"],
    ["Total omzet", revenue()],
    ["Total modal terpakai", costTotal()],
    ["Estimasi keuntungan", profitKnown() ? profit() : "Modal belum lengkap"],
    [],
    ["Produk", "Terjual", "Omzet", "Modal", "Estimasi laba"],

    ...["thai", "matcha"].map((k) => {
      const qty = sold(k);
      const cost = qty * (Number(data.cost[k]) || 0);

      return [
        k === "thai" ? "Thai Tea Cream Cheese" : "Matcha Cream Cheese",
        qty,
        productRevenue[k],
        cost,
        productRevenue[k] - cost,
      ];
    }),
  ];

  csvDownload("CloudyCheese_Laporan_Penjualan.csv", rows);
};

document.getElementById("print-report").onclick = () => window.print();

// =====================================================
// RESET RIWAYAT TRANSAKSI
// =====================================================

document.getElementById("reset-data").onclick = async () => {
  if (
    confirm(
      "Yakin reset semua riwayat transaksi? Tindakan ini tidak dapat dibatalkan.",
    )
  ) {
    const { error } = await supabaseClient
      .from("transactions")
      .delete()
      .neq("id", "");

    if (error) {
      console.error(error);
      toast("Data transaksi gagal direset.");
      return;
    }

    await save();
    toast("Riwayat transaksi telah direset.");
  }
};

// =====================================================
// TANGGAL DASHBOARD
// =====================================================

document.getElementById("today").textContent = new Date().toLocaleDateString(
  "id-ID",
  {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  },
);
