const API_BEDS_URL = "/api/beds";
const API_LOGIN_URL = "/api/login";
const API_LOGOUT_URL = "/api/logout";
const API_SESSION_URL = "/api/session";

function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function cloneDefaultBeds() {
  return defaultBeds.map((bed) => ({
    ...bed,
    sales: []
  }));
}

const defaultBeds = Array.from({ length: 24 }, (_, index) => {
  const number = index + 1;

  return {
    id: makeId(),
    number,
    row: Math.ceil(number / 6),
    sales: []
  };
});

let beds = cloneDefaultBeds();
let selectedId = null;
let searchTerm = "";
let lastBedsSnapshot = JSON.stringify(beds);
let currentSession = null;

const grid = document.querySelector("#sunbedGrid");
const detailPanel = document.querySelector("#detailPanel");
const detailTemplate = document.querySelector("#detailTemplate");
const searchInput = document.querySelector("#searchInput");
const loginForm = document.querySelector("#loginForm");
const loginError = document.querySelector("#loginError");
const reportModal = document.querySelector("#reportModal");
const reportBody = document.querySelector("#reportBody");
const reportDateSelect = document.querySelector("#reportDateSelect");
let currentReportBeds = beds;
let currentReportDate = "";

document.querySelector("#todayLabel").textContent = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "full"
}).format(new Date());

initializeSession();

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = loginForm.elements.username.value.trim();
  const password = loginForm.elements.password.value;

  try {
    const response = await fetch(API_LOGIN_URL, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": getCookie("csrftoken")
      },
      body: JSON.stringify({ username, password })
    });

    if (!response.ok) throw new Error("Invalid credentials");
    currentSession = await response.json();
    loginError.textContent = "";
    syncSessionView();
    await refreshBedsFromServer();
    render();
    return;
  } catch (error) {
    console.error(error);
  }

  loginError.textContent = "Kullanici adi veya sifre hatali.";
});

document.querySelector("#logoutButton").addEventListener("click", async () => {
  await fetch(API_LOGOUT_URL, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-CSRFToken": getCookie("csrftoken") }
  });
  currentSession = null;
  selectedId = null;
  syncSessionView();
});

searchInput.addEventListener("input", (event) => {
  searchTerm = event.target.value.trim().toLocaleLowerCase("tr-TR");
  render();
});

document.querySelector("#addRowButton").addEventListener("click", async () => {
  const maxNumber = Math.max(...beds.map((bed) => bed.number));
  const additions = Array.from({ length: 6 }, (_, index) => ({
    id: makeId(),
    number: maxNumber + index + 1,
    row: Math.ceil((maxNumber + index + 1) / 6),
    sales: []
  }));
  beds = [...beds, ...additions];
  await saveBeds();
  render();
});

document.querySelector("#reportButton").addEventListener("click", openReport);
document.querySelector("#closeReportButton").addEventListener("click", closeReport);
document.querySelector("#printReportButton").addEventListener("click", () => window.print());
document.querySelector("#downloadCsvButton").addEventListener("click", downloadCsvReport);
document.querySelector("#downloadPdfButton").addEventListener("click", downloadPdfReport);
reportDateSelect.addEventListener("change", () => renderReportForDate(reportDateSelect.value));

reportModal.addEventListener("click", (event) => {
  if (event.target === reportModal) closeReport();
});

window.setInterval(async () => {
  if (!getSession()) return;
  await refreshBedsFromServer();
}, 1000);

document.querySelector("#clearSelectionButton").addEventListener("click", () => {
  selectedId = null;
  render();
});

function syncSessionView() {
  const session = getSession();
  const isLoggedIn = Boolean(session);
  document.body.classList.toggle("locked", !isLoggedIn);
  document.body.classList.toggle("release-only", session && session.role === "release");
}

function getSession() {
  return currentSession && currentSession.authenticated ? currentSession : null;
}

function isAdmin() {
  const session = getSession();
  return Boolean(session && session.role === "admin");
}

function normalizeBed(bed) {
  const sales = Array.isArray(bed.sales)
    ? bed.sales.map(normalizeSale)
    : Number(bed.price || 0) > 0
      ? [createSale(Number(bed.price || 0), false)]
      : [];

  return {
    id: bed.id ?? makeId(),
    number: bed.number,
    row: bed.row ?? Math.ceil(bed.number / 6),
    sales
  };
}

function normalizeSale(sale) {
  return {
    id: sale.id ?? makeId(),
    amount: Number(sale.amount ?? sale.price ?? 0),
    paidAt: sale.paidAt ?? new Date().toISOString(),
    releasedAt: sale.releasedAt ?? null
  };
}

function createSale(amount, isActive = true) {
  return {
    id: makeId(),
    amount,
    paidAt: new Date().toISOString(),
    releasedAt: isActive ? null : new Date().toISOString()
  };
}

async function loadBedsFromServer() {
  const response = await fetch(API_BEDS_URL, { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("Veri sunucusuna baglanilamadi.");
  const data = await response.json();
  return (data.beds ?? data).map(normalizeBed);
}

async function saveBeds() {
  const response = await fetch(API_BEDS_URL, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": getCookie("csrftoken")
    },
    body: JSON.stringify({ beds })
  });
  if (!response.ok) throw new Error("Veri kaydedilemedi.");
  const data = await response.json();
  beds = (data.beds ?? data).map(normalizeBed);
  lastBedsSnapshot = JSON.stringify(beds);
}

async function refreshBedsFromServer() {
  try {
    const nextBeds = await loadBedsFromServer();
    const nextSnapshot = JSON.stringify(nextBeds);
    if (nextSnapshot === lastBedsSnapshot) return;

    beds = nextBeds;
    lastBedsSnapshot = nextSnapshot;
  } catch (error) {
    console.error(error);
    return;
  }

  if (selectedId && !beds.some((bed) => bed.id === selectedId)) {
    selectedId = null;
  }
  if (getSession()) render();
}

function render() {
  renderMetrics();
  renderGrid();
  renderDetail();
}

function renderMetrics() {
  const activeCount = beds.filter(hasActiveSale).length;
  const paidCount = getAllSales().length;
  const revenue = getAllSales().reduce((total, sale) => total + Number(sale.amount || 0), 0);

  document.querySelector("#totalCount").textContent = beds.length;
  document.querySelector("#paidCount").textContent = paidCount;
  document.querySelector("#availableCount").textContent = beds.length - activeCount;
  document.querySelector("#revenueTotal").textContent = new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0
  }).format(revenue);
}

function renderGrid() {
  const visibleBeds = beds.filter((bed) => {
    const activeSale = getActiveSale(bed);
    const total = getBedTotal(bed);
    const activeAmount = activeSale ? activeSale.amount : "";
    const haystack = `${bed.number} ${activeAmount} ${total}`.toLocaleLowerCase("tr-TR");
    return haystack.includes(searchTerm);
  });

  document.querySelector("#visibleCount").textContent = `${visibleBeds.length} sezlong goruntuleniyor`;
  grid.replaceChildren(...visibleBeds.map(createBedButton));
}

function createBedButton(bed) {
  const button = document.createElement("button");
  button.className = "sunbed";
  button.type = "button";
  button.classList.toggle("selected", bed.id === selectedId);
  button.setAttribute("aria-label", `${bed.number} numarali sezlong`);

  const number = document.createElement("span");
  number.className = "sunbed-number";
  number.textContent = `#${bed.number}`;

  const activeSale = getActiveSale(bed);
  button.classList.toggle("is-occupied", Boolean(activeSale));
  button.classList.toggle("is-available", !activeSale);

  const payment = document.createElement("span");
  payment.className = "sunbed-payment";
  payment.textContent = activeSale ? formatCurrency(activeSale.amount) : "Musait";

  const meta = document.createElement("span");
  meta.className = "sunbed-meta";
  meta.textContent = activeSale ? "Odendi / Dolu" : "Bos";

  button.append(number, payment, meta);
  button.addEventListener("click", async () => {
    if (!isAdmin()) {
      const sale = getActiveSale(bed);
      if (!sale) return;
      await updateBed(bed.id, {
        sales: bed.sales.map((item) => item.id === sale.id ? { ...item, releasedAt: new Date().toISOString() } : item)
      });
      return;
    }

    selectedId = bed.id;
    render();
    scrollDetailIntoViewOnMobile();
  });
  return button;
}

function renderDetail() {
  const bed = beds.find((item) => item.id === selectedId);
  if (!bed) {
    detailPanel.innerHTML = '<div class="empty-state"><strong>Bir sezlong sec</strong><p>Odeme tutarini buradan guncelle.</p></div>';
    return;
  }

  const fragment = detailTemplate.content.cloneNode(true);
  const form = fragment.querySelector("form");

  fragment.querySelector("h2").textContent = `#${bed.number}`;

  const activeSale = getActiveSale(bed);
  form.elements.price.value = activeSale ? activeSale.amount : "";
  form.elements.price.disabled = !isAdmin();
  form.querySelector('button[type="submit"]').hidden = !isAdmin();
  form.querySelector("[data-clear]").textContent = activeSale ? "Bosalt" : "Temizle";
  form.querySelector("[data-clear]").disabled = !activeSale && !isAdmin();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!isAdmin()) return;
    const amount = Number(form.elements.price.value || 0);
    if (amount <= 0) return;

    updateBed(bed.id, {
      sales: activeSale
        ? bed.sales.map((sale) => sale.id === activeSale.id ? { ...sale, amount } : sale)
        : [...bed.sales, createSale(amount)]
    });
  });

  fragment.querySelector("[data-clear]").addEventListener("click", () => {
    const sale = getActiveSale(bed);
    if (!sale) {
      if (!isAdmin()) return;
      form.elements.price.value = "";
      return;
    }

    updateBed(bed.id, {
      sales: bed.sales.map((item) => item.id === sale.id ? { ...item, releasedAt: new Date().toISOString() } : item)
    });
  });

  detailPanel.replaceChildren(fragment);
}

async function updateBed(id, patch) {
  beds = beds.map((bed) => bed.id === id ? { ...bed, ...patch } : bed);
  await saveBeds();
  render();
}

function scrollDetailIntoViewOnMobile() {
  if (!window.matchMedia("(max-width: 760px)").matches) return;
  window.setTimeout(() => {
    detailPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 50);
}

async function fetchReportData(date) {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  const response = await fetch(`/api/report${query}`, { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("Rapor verisi alinamadi.");
  const data = await response.json();
  return {
    date: data.date,
    dates: data.dates || [],
    beds: (data.beds || []).map(normalizeBed)
  };
}

function buildReport(reportBeds = beds, reportDate = "") {
  const sales = getAllSales(reportBeds);
  const bedSummaries = reportBeds
    .map((bed) => {
      const total = bed.sales.reduce((sum, sale) => sum + Number(sale.amount || 0), 0);
      return {
        number: bed.number,
        rentalCount: bed.sales.length,
        total,
        isActive: hasActiveSale(bed)
      };
    })
    .filter((bed) => bed.rentalCount > 0);
  const activeCount = reportBeds.filter(hasActiveSale).length;
  const totalRevenue = sales.reduce((total, sale) => total + Number(sale.amount || 0), 0);
  const averageRevenue = sales.length ? totalRevenue / sales.length : 0;

  return {
    date: formatReportDate(reportDate),
    fileDate: reportDate || new Date().toISOString().slice(0, 10),
    totalBeds: reportBeds.length,
    servedCount: sales.length,
    availableCount: reportBeds.length - activeCount,
    totalRevenue,
    averageRevenue,
    sales,
    bedSummaries
  };
}

async function openReport() {
  const data = await fetchReportData();
  currentReportBeds = data.beds;
  currentReportDate = data.date;
  populateReportDates(data.dates, data.date);
  renderReport(currentReportBeds, currentReportDate);
  reportModal.classList.add("open");
  reportModal.setAttribute("aria-hidden", "false");
}

async function renderReportForDate(date) {
  const data = await fetchReportData(date);
  currentReportBeds = data.beds;
  currentReportDate = data.date;
  renderReport(currentReportBeds, currentReportDate);
}

function populateReportDates(dates, selectedDate) {
  reportDateSelect.replaceChildren(...dates.map((date) => {
    const option = document.createElement("option");
    option.value = date;
    option.textContent = formatReportDate(date);
    option.selected = date === selectedDate;
    return option;
  }));
}

function renderReport(reportBeds, reportDate) {
  const report = buildReport(reportBeds, reportDate);
  const currency = new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0
  });

  reportBody.innerHTML = "";

  const summary = document.createElement("div");
  summary.className = "report-stats";
  summary.innerHTML = `
    <div class="report-stat"><span>Tarih</span><strong>${report.date}</strong></div>
    <div class="report-stat"><span>Islem Goren</span><strong>${report.servedCount}</strong></div>
    <div class="report-stat"><span>Musait</span><strong>${report.availableCount}</strong></div>
    <div class="report-stat"><span>Gelir</span><strong>${currency.format(report.totalRevenue)}</strong></div>
  `;

  const table = document.createElement("table");
  table.className = "report-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Sezlong</th>
        <th>Kac Sefer Doldu</th>
        <th>Toplam Kazanc</th>
        <th>Durum</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;

  const rows = report.bedSummaries.length ? report.bedSummaries : [{
    number: "-",
    rentalCount: 0,
    total: 0,
    isActive: false
  }];

  const tbody = table.querySelector("tbody");
  rows.forEach((bed) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>#${bed.number}</td>
      <td>${bed.rentalCount ? `${bed.rentalCount}. kez` : "-"}</td>
      <td>${currency.format(Number(bed.total || 0))}</td>
      <td>${bed.isActive ? "Odendi / Dolu" : "Bosaldi"}</td>
    `;
    tbody.append(row);
  });

  reportBody.append(summary, table);
}

function closeReport() {
  reportModal.classList.remove("open");
  reportModal.setAttribute("aria-hidden", "true");
}

function downloadCsvReport() {
  const report = buildReport(currentReportBeds, currentReportDate);
  const headers = ["Sezlong", "Kac Sefer Doldu", "Toplam Kazanc", "Durum"];
  const rows = report.bedSummaries.map((bed) => [
    bed.number,
    `${bed.rentalCount}. kez`,
    bed.total,
    bed.isActive ? "Odendi / Dolu" : "Bosaldi"
  ]);
  const csv = [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gun-sonu-raporu-${report.fileDate}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadPdfReport() {
  const report = buildReport(currentReportBeds, currentReportDate);
  const lines = buildPdfLines(report);
  const pdf = createSimplePdf(lines);
  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gun-sonu-raporu-${report.fileDate}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}

function buildPdfLines(report) {
  const lines = [
    "Gun Sonu Raporu",
    `Tarih: ${report.date}`,
    `Toplam Sezlong: ${report.totalBeds}`,
    `Islem Goren: ${report.servedCount}`,
    `Musait: ${report.availableCount}`,
    `Toplam Kazanc: ${formatCurrency(report.totalRevenue).replace("₺", "TL ")}`,
    "",
    "Sezlong | Kac Sefer Doldu | Toplam Kazanc | Durum"
  ];

  if (!report.bedSummaries.length) {
    lines.push("Kayit yok");
    return lines;
  }

  report.bedSummaries.forEach((bed) => {
    const status = bed.isActive ? "Odendi / Dolu" : "Bosaldi";
    const total = formatCurrency(bed.total).replace("₺", "TL ");
    lines.push(`#${bed.number} | ${bed.rentalCount}. kez | ${total} | ${status}`);
  });

  return lines;
}

function createSimplePdf(lines) {
  const chunks = [];
  for (let index = 0; index < lines.length; index += 34) {
    chunks.push(lines.slice(index, index + 34));
  }

  const objects = [];
  const pageIds = [];

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";

  chunks.forEach((pageLines, pageIndex) => {
    const pageId = 3 + pageIndex * 2;
    const contentId = pageId + 1;
    pageIds.push(pageId);

    const content = [
      "BT",
      "/F1 12 Tf",
      "50 790 Td",
      ...pageLines.map((line, lineIndex) => {
        const sizeCommand = lineIndex === 0 && pageIndex === 0 ? "/F1 18 Tf " : "";
        return `${lineIndex === 0 ? sizeCommand : ""}(${escapePdfText(line)}) Tj 0 -20 Td`;
      }),
      "ET"
    ].join("\n");

    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}

function escapePdfText(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)")
    .replace(/[^\x20-\x7E]/g, "");
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

async function initializeSession() {
  try {
    const response = await fetch(API_SESSION_URL, { cache: "no-store", credentials: "same-origin" });
    currentSession = response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    currentSession = null;
  }

  syncSessionView();
  if (getSession()) {
    await refreshBedsFromServer();
    render();
  }
}

function getCookie(name) {
  const cookies = document.cookie ? document.cookie.split(";") : [];
  for (const cookie of cookies) {
    const [key, ...parts] = cookie.trim().split("=");
    if (key === name) return decodeURIComponent(parts.join("="));
  }
  return "";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatCurrency(value) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function formatReportDate(value) {
  const date = value ? new Date(`${value}T12:00:00`) : new Date();
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "full" }).format(date);
}

function getActiveSale(bed) {
  return bed.sales.find((sale) => !sale.releasedAt);
}

function hasActiveSale(bed) {
  return Boolean(getActiveSale(bed));
}

function getBedTotal(bed) {
  return bed.sales.reduce((total, sale) => total + Number(sale.amount || 0), 0);
}

function getAllSales(sourceBeds = beds) {
  return sourceBeds.flatMap((bed) => bed.sales.map((sale) => ({
    ...sale,
    number: bed.number
  })));
}

syncSessionView();
