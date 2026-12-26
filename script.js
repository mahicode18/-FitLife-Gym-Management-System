/* =====================================================================
   FitLife Gym — Interactive Frontend Logic (mirrors Java FitLife rules)
   ===================================================================== */

const GST_RATE = 0.18;
const LOW_SLOT_THRESHOLD = 10;
const DISCOUNT_RATES = {
  Student: 0.15,
  Corporate: 0.10
};
const STORAGE_KEY = "fitlife_gym_state_v1";

const DEFAULT_PLANS = [
  { planId: 101, planName: "Monthly Gym", category: "Gym", fee: 1200.0, slots: 30, initialSlots: 30 },
  { planId: 102, planName: "Quarterly Gym", category: "Gym", fee: 3200.0, slots: 20, initialSlots: 20 },
  { planId: 103, planName: "Yoga Batch", category: "Yoga", fee: 900.0, slots: 25, initialSlots: 25 },
  { planId: 104, planName: "Zumba Batch", category: "Dance", fee: 1000.0, slots: 20, initialSlots: 20 },
  { planId: 105, planName: "Personal Training", category: "Premium", fee: 4500.0, slots: 5, initialSlots: 5 },
  { planId: 106, planName: "Swimming Monthly", category: "Pool", fee: 1800.0, slots: 15, initialSlots: 15 }
];

// Custom Errors mirroring Java checked exceptions
class PlanNotFoundError extends Error {
  constructor(planId) {
    super(`Plan ID ${planId} does not exist.`);
    this.name = "PlanNotFoundError";
  }
}

class SlotsNotAvailableError extends Error {
  constructor(planName, requested, available) {
    super(`Not enough slots for ${planName} (Requested: ${requested}, Available: ${available}). Enrolment rejected — no plan slots were modified.`);
    this.name = "SlotsNotAvailableError";
  }
}

// Custom LIFO Stack mirroring Java ItemStack for Undo functionality
class ItemStack {
  constructor(capacity = 100) {
    this.planIndices = [];
    this.quantities = [];
    this.capacity = capacity;
  }

  push(planIndex, quantity) {
    if (this.planIndices.length >= this.capacity) {
      return false;
    }
    this.planIndices.push(planIndex);
    this.quantities.push(quantity);
    return true;
  }

  pop() {
    if (this.isEmpty()) {
      return null;
    }
    return {
      planIndex: this.planIndices.pop(),
      quantity: this.quantities.pop()
    };
  }

  isEmpty() {
    return this.planIndices.length === 0;
  }

  size() {
    return this.planIndices.length;
  }

  clear() {
    this.planIndices = [];
    this.quantities = [];
  }

  toItems() {
    return this.planIndices.map((planIndex, idx) => ({
      planIndex,
      quantity: this.quantities[idx]
    }));
  }
}

// Application State
let plans = cloneDefaultPlans();
let enrolments = [];
let enrolmentCounter = 0;
let activeCategory = "All";
const undoStack = new ItemStack(100);

function cloneDefaultPlans() {
  return DEFAULT_PLANS.map((p) => ({ ...p }));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (Array.isArray(saved.plans) && saved.plans.length === DEFAULT_PLANS.length) {
      plans = saved.plans;
    }
    if (Array.isArray(saved.enrolments)) {
      enrolments = saved.enrolments;
    }
    if (typeof saved.enrolmentCounter === "number") {
      enrolmentCounter = saved.enrolmentCounter;
    }
  } catch {
    // Ignore storage errors and start with defaults
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ plans, enrolments, enrolmentCounter })
    );
  } catch {
    // Ignore storage errors
  }
}

// Helpers
function formatCurrency(amount) {
  return "₹" + Number(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = String(text);
  return div.innerHTML;
}

function getTrainerGroup(token) {
  return (token & 1) === 1 ? "A" : "B";
}

function getPlanStatus(slots) {
  return slots < LOW_SLOT_THRESHOLD ? "LOW" : "OK";
}

function findPlanIndexById(planId) {
  for (let i = 0; i < plans.length; i++) {
    if (plans[i].planId === planId) {
      return i;
    }
  }
  throw new PlanNotFoundError(planId);
}

// Recursive subtotal calculation mirroring Enrolment.recursiveSubtotal()
function recursiveSubtotal(items, index = 0) {
  if (index === items.length) {
    return 0;
  }
  const item = items[index];
  const lineAmount = plans[item.planIndex].fee * item.quantity;
  return lineAmount + recursiveSubtotal(items, index + 1);
}

function calculateBillTotals(items, memberType) {
  const subtotal = recursiveSubtotal(items, 0);
  const discountRate = DISCOUNT_RATES[memberType] ?? 0;
  const discountAmount = subtotal * discountRate;
  const discountedAmount = subtotal - discountAmount;
  const gstAmount = discountedAmount * GST_RATE;
  const finalTotal = discountedAmount + gstAmount;

  return {
    subtotal,
    discountRate,
    discountAmount,
    discountedAmount,
    gstAmount,
    finalTotal
  };
}

function getSelectedMemberType() {
  const checked = document.querySelector('input[name="memberType"]:checked');
  return checked ? checked.value : "Student";
}

function showAlert(elementId, message, type = "error") {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = message;
  el.className = `alert-box alert-${type}`;
}

function clearAlert(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = "";
  el.className = "alert-box hidden";
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "all 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}

// Renderers
function renderPlans() {
  const grid = document.getElementById("plansGrid");
  const tbody = document.getElementById("plansTableBody");
  const select = document.getElementById("planSelect");

  const filtered = activeCategory === "All"
    ? plans
    : plans.filter((p) => p.category === activeCategory);

  grid.innerHTML = filtered.map((plan) => {
    const status = getPlanStatus(plan.slots);
    const pillClass = plan.slots === 0 ? "status-full" : status === "LOW" ? "status-low" : "status-ok";
    const fillClass = plan.slots === 0 ? "fill-amber" : status === "LOW" ? "fill-amber" : plan.category === "Premium" ? "fill-blue" : "fill-green";
    const pct = Math.max(0, Math.min(100, Math.round((plan.slots / plan.initialSlots) * 100)));
    const isPremium = plan.category === "Premium" ? "plan-premium" : "";

    return `
      <article class="plan-card ${isPremium}">
        <div class="plan-card-top">
          <span class="plan-id-tag">ID ${plan.planId}</span>
          <span class="status-pill ${pillClass}">${plan.slots === 0 ? "FULL" : status}</span>
        </div>
        <div class="plan-category">${escapeHtml(plan.category)}</div>
        <h3 class="plan-name">${escapeHtml(plan.planName)}</h3>
        <div class="plan-price">
          <strong>${formatCurrency(plan.fee)}</strong>
          <span>+ 18% GST</span>
        </div>
        <div class="plan-slot-meta">
          <div class="slot-meta-row">
            <span>Available Slots</span>
            <strong>${plan.slots} / ${plan.initialSlots}</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${fillClass}" style="width: ${pct}%"></div>
          </div>
        </div>
        <button type="button" class="btn ${plan.slots === 0 ? "btn-ghost" : "btn-secondary"} btn-block" data-quick-add="${plan.planId}" ${plan.slots === 0 ? "disabled" : ""}>
          ${plan.slots === 0 ? "Sold Out" : "Add to Enrolment"}
        </button>
      </article>
    `;
  }).join("");

  tbody.innerHTML = plans.map((plan) => {
    const status = getPlanStatus(plan.slots);
    const pillClass = plan.slots === 0 ? "status-full" : status === "LOW" ? "status-low" : "status-ok";
    return `
      <tr>
        <td class="mono-value accent-blue">${plan.planId}</td>
        <td><strong>${escapeHtml(plan.planName)}</strong></td>
        <td>${escapeHtml(plan.category)}</td>
        <td class="mono-value">${formatCurrency(plan.fee)}</td>
        <td class="mono-value">${plan.slots}</td>
        <td><span class="status-pill ${pillClass}">${plan.slots === 0 ? "FULL" : status}</span></td>
        <td class="text-right">
          <button type="button" class="btn btn-outline btn-sm" data-quick-add="${plan.planId}" ${plan.slots === 0 ? "disabled" : ""}>
            + Select
          </button>
        </td>
      </tr>
    `;
  }).join("");

  const currentSelectVal = select.value;
  select.innerHTML = plans.map((plan) =>
    `<option value="${plan.planId}">${plan.planId} — ${escapeHtml(plan.planName)} (${formatCurrency(plan.fee)} | ${plan.slots} slots)</option>`
  ).join("");
  if (currentSelectVal && plans.some((p) => String(p.planId) === currentSelectVal)) {
    select.value = currentSelectVal;
  }

  document.querySelectorAll("[data-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const planId = Number(btn.dataset.quickAdd);
      handleQuickAdd(planId);
    });
  });
}

function renderCartAndPreview() {
  const items = undoStack.toItems();
  const listEl = document.getElementById("selectedItemsList");
  const countText = document.getElementById("stackCountText");
  const undoBtn = document.getElementById("undoBtn");
  const clearBtn = document.getElementById("clearCartBtn");
  const memberType = getSelectedMemberType();

  countText.textContent = `${items.length} ${items.length === 1 ? "item" : "items"} in stack`;
  undoBtn.disabled = items.length === 0;
  clearBtn.disabled = items.length === 0;

  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state">No plans added yet. Select a plan above or click <strong>Add to Enrolment</strong> on any plan card.</div>`;
  } else {
    listEl.innerHTML = items.map((item, idx) => {
      const plan = plans[item.planIndex];
      const lineAmount = plan.fee * item.quantity;
      const isTop = idx === items.length - 1;
      return `
        <div class="stack-item ${isTop ? "stack-top" : ""}">
          <div class="stack-item-info">
            <strong>${escapeHtml(plan.planName)} ${isTop ? '<span class="mono-tag">TOP</span>' : ""}</strong>
            <small>ID ${plan.planId} • ${formatCurrency(plan.fee)} × ${item.quantity}</small>
          </div>
          <div class="stack-item-right">
            <span class="stack-amount">${formatCurrency(lineAmount)}</span>
          </div>
        </div>
      `;
    }).join("");
  }

  // Live Bill Preview
  const badge = document.getElementById("previewDiscountBadge");
  badge.textContent = `${memberType.toUpperCase()} • ${Math.round(DISCOUNT_RATES[memberType] * 100)}%`;
  badge.className = `discount-badge ${memberType === "Corporate" ? "corporate" : ""}`;

  const previewLines = document.getElementById("previewLines");
  if (items.length === 0) {
    previewLines.innerHTML = `<p class="muted-text">Add plans to see itemized subtotal, discount, GST, and final total calculated live.</p>`;
  } else {
    previewLines.innerHTML = items.map((item) => {
      const plan = plans[item.planIndex];
      return `
        <div class="preview-line">
          <span>${escapeHtml(plan.planName)} × ${item.quantity}</span>
          <strong class="mono-value">${formatCurrency(plan.fee * item.quantity)}</strong>
        </div>
      `;
    }).join("");
  }

  const totals = calculateBillTotals(items, memberType);
  document.getElementById("previewSubtotal").textContent = formatCurrency(totals.subtotal);
  document.getElementById("previewDiscountLabel").textContent = `Discount (${Math.round(totals.discountRate * 100)}%)`;
  document.getElementById("previewDiscount").textContent = `- ${formatCurrency(totals.discountAmount)}`;
  document.getElementById("previewDiscounted").textContent = formatCurrency(totals.discountedAmount);
  document.getElementById("previewGst").textContent = `+ ${formatCurrency(totals.gstAmount)}`;
  document.getElementById("previewTotal").textContent = formatCurrency(totals.finalTotal);

  const nextToken = enrolmentCounter + 1;
  const nextGroup = getTrainerGroup(nextToken);
  document.getElementById("nextEnrolmentId").textContent = `GYM${nextToken}`;
  const groupEl = document.getElementById("nextTrainerGroup");
  groupEl.textContent = `Group ${nextGroup}`;
  groupEl.className = `mono-value ${nextGroup === "A" ? "accent-green" : "accent-blue"}`;
}

function renderInvoice(enrolment) {
  const wrapper = document.getElementById("billDisplay");
  wrapper.classList.remove("hidden");

  // Compute read-only totals without mutating stored enrolment
  const totals = calculateBillTotals(enrolment.items, enrolment.memberType);

  document.getElementById("invId").textContent = enrolment.enrolmentId;
  document.getElementById("invToken").textContent = enrolment.token;
  const invGroup = document.getElementById("invGroup");
  invGroup.textContent = `Group ${enrolment.trainerGroup}`;
  invGroup.className = `mono-value ${enrolment.trainerGroup === "A" ? "accent-green" : "accent-blue"}`;

  document.getElementById("invMemberName").textContent = enrolment.memberName;
  document.getElementById("invMemberType").textContent = `${enrolment.memberType} (${Math.round(totals.discountRate * 100)}% Discount)`;
  document.getElementById("invDate").textContent = enrolment.issuedAt;

  const tbody = document.getElementById("invItemsBody");
  tbody.innerHTML = enrolment.items.map((item) => {
    const plan = plans[item.planIndex];
    const lineAmount = plan.fee * item.quantity;
    return `
      <tr>
        <td><strong>${escapeHtml(plan.planName)}</strong></td>
        <td>${escapeHtml(plan.category)}</td>
        <td class="text-center mono-value">${item.quantity}</td>
        <td class="text-right mono-value">${formatCurrency(plan.fee)}</td>
        <td class="text-right mono-value">${formatCurrency(lineAmount)}</td>
      </tr>
    `;
  }).join("");

  document.getElementById("invSubtotal").textContent = formatCurrency(totals.subtotal);
  document.getElementById("invDiscountLabel").textContent = `Discount (${Math.round(totals.discountRate * 100)}%)`;
  document.getElementById("invDiscount").textContent = `- ${formatCurrency(totals.discountAmount)}`;
  document.getElementById("invDiscounted").textContent = formatCurrency(totals.discountedAmount);
  document.getElementById("invGst").textContent = `+ ${formatCurrency(totals.gstAmount)}`;
  document.getElementById("invTotal").textContent = formatCurrency(totals.finalTotal);
}

function renderRecentChips() {
  const container = document.getElementById("recentBillChips");
  if (enrolments.length === 0) {
    container.innerHTML = `<span class="muted-text">No enrolments recorded yet.</span>`;
    return;
  }

  container.innerHTML = `<span class="muted-text">Quick lookup:</span>` +
    enrolments.slice().reverse().slice(0, 8).map((e) =>
      `<button type="button" class="chip" data-view-id="${e.enrolmentId}">${e.enrolmentId}</button>`
    ).join("");

  container.querySelectorAll("[data-view-id]").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.getElementById("billSearchInput").value = chip.dataset.viewId;
      searchAndDisplayBill(chip.dataset.viewId);
    });
  });
}

function renderDashboardAndHero() {
  const totalEnrolments = enrolments.length;
  let totalRevenue = 0;
  let groupA = 0;
  let groupB = 0;
  const planQuantities = new Array(plans.length).fill(0);

  for (let i = 0; i < totalEnrolments; i++) {
    const e = enrolments[i];
    const totals = calculateBillTotals(e.items, e.memberType);
    totalRevenue += totals.finalTotal;

    if (e.trainerGroup === "A") groupA++;
    else groupB++;

    for (let j = 0; j < e.items.length; j++) {
      planQuantities[e.items[j].planIndex] += e.items[j].quantity;
    }
  }

  const remainingSlots = plans.reduce((sum, p) => sum + p.slots, 0);
  const lowSlotCount = plans.filter((p) => p.slots < LOW_SLOT_THRESHOLD).length;

  // Most popular plan (handles ties & 0 enrolments)
  const maxQty = Math.max(0, ...planQuantities);
  let popularText = "None";
  let popularMeta = "No enrolments recorded yet";

  if (totalEnrolments > 0 && maxQty > 0) {
    const winners = [];
    for (let i = 0; i < plans.length; i++) {
      if (planQuantities[i] === maxQty) {
        winners.push(plans[i].planName);
      }
    }
    popularText = winners.join(", ");
    popularMeta = `${maxQty} ${maxQty === 1 ? "slot" : "slots"} enrolled`;
  }

  // Hero metrics
  document.getElementById("heroPlanCount").textContent = plans.length;
  document.getElementById("heroSlotCount").textContent = remainingSlots;
  document.getElementById("heroEnrolmentCount").textContent = totalEnrolments;
  document.getElementById("heroRevenue").textContent = formatCurrency(totalRevenue);

  // Dashboard KPIs
  document.getElementById("dashTotalEnrolments").textContent = totalEnrolments;
  document.getElementById("dashTotalRevenue").textContent = formatCurrency(totalRevenue);
  document.getElementById("dashPopularPlan").textContent = popularText;
  document.getElementById("dashPopularMeta").textContent = popularMeta;
  document.getElementById("dashRemainingSlots").textContent = remainingSlots;
  document.getElementById("dashLowSlotCount").textContent =
    `${lowSlotCount} ${lowSlotCount === 1 ? "plan" : "plans"} flagged LOW`;

  // Popularity Chart
  const chartEl = document.getElementById("popularityChart");
  const chartMax = Math.max(1, maxQty);
  chartEl.innerHTML = plans.map((plan, idx) => {
    const qty = planQuantities[idx];
    const width = Math.round((qty / chartMax) * 100);
    const barClass = qty === maxQty && maxQty > 0 ? "fill-green" : "fill-blue";
    return `
      <div class="bar-row">
        <span class="bar-label" title="${escapeHtml(plan.planName)}">${escapeHtml(plan.planName)}</span>
        <div class="progress-track">
          <div class="progress-fill ${barClass}" style="width: ${width}%"></div>
        </div>
        <span class="bar-value">${qty} qty</span>
      </div>
    `;
  }).join("");

  // Trainer Group Split
  const aPct = totalEnrolments === 0 ? 0 : Math.round((groupA / totalEnrolments) * 100);
  const bPct = totalEnrolments === 0 ? 0 : Math.round((groupB / totalEnrolments) * 100);
  document.getElementById("groupACount").textContent = `${groupA} (${aPct}%)`;
  document.getElementById("groupBCount").textContent = `${groupB} (${bPct}%)`;
  document.getElementById("groupABar").style.width = `${aPct}%`;
  document.getElementById("groupBBar").style.width = `${bPct}%`;

  // Enrolments Table
  const tbody = document.getElementById("enrolmentsTableBody");
  if (totalEnrolments === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-table-cell">No successful enrolments recorded yet. Complete your first enrolment above.</td></tr>`;
    return;
  }

  tbody.innerHTML = enrolments.slice().reverse().map((e) => {
    const totals = calculateBillTotals(e.items, e.memberType);
    const summary = e.items.map((i) => `${plans[i.planIndex].planName} ×${i.quantity}`).join(", ");
    return `
      <tr class="clickable-row" data-row-id="${e.enrolmentId}">
        <td class="mono-value accent-green">${e.enrolmentId}</td>
        <td class="mono-value">#${e.token}</td>
        <td><span class="status-pill ${e.trainerGroup === "A" ? "status-ok" : "status-low"}">Group ${e.trainerGroup}</span></td>
        <td><strong>${escapeHtml(e.memberName)}</strong></td>
        <td>${escapeHtml(e.memberType)}</td>
        <td>${escapeHtml(summary)}</td>
        <td class="text-right mono-value"><strong>${formatCurrency(totals.finalTotal)}</strong></td>
        <td class="text-right">
          <button type="button" class="btn btn-outline btn-sm" data-row-id="${e.enrolmentId}">View</button>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-row-id]").forEach((el) => {
    el.addEventListener("click", (evt) => {
      evt.stopPropagation();
      const id = el.dataset.rowId;
      document.getElementById("billSearchInput").value = id;
      searchAndDisplayBill(id);
      document.getElementById("bill").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderAll() {
  renderPlans();
  renderCartAndPreview();
  renderRecentChips();
  renderDashboardAndHero();
}

// Actions
function handleQuickAdd(planId) {
  try {
    const idx = findPlanIndexById(planId);
    if (!undoStack.push(idx, 1)) {
      showAlert("enrolAlert", "Maximum plans per enrolment reached (100).", "error");
      return;
    }
    document.getElementById("planSelect").value = String(planId);
    document.getElementById("planIdInput").value = String(planId);
    clearAlert("enrolAlert");
    renderCartAndPreview();
    showToast(`Added ${plans[idx].planName} × 1 to enrolment`, "success");
    document.getElementById("enrol").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    showAlert("enrolAlert", err.message, "error");
  }
}

function handleAddPlan() {
  const idRaw = document.getElementById("planIdInput").value.trim();
  const qtyRaw = document.getElementById("planQtyInput").value.trim();

  if (idRaw === "" || !/^-?\d+$/.test(idRaw)) {
    showAlert("enrolAlert", "Invalid Plan ID. Please enter a numeric Plan ID (e.g., 101).", "error");
    return;
  }

  const planId = Number(idRaw);

  if (planId === -1) {
    handleUndo();
    return;
  }

  if (qtyRaw === "" || !/^-?\d+$/.test(qtyRaw)) {
    showAlert("enrolAlert", "Invalid quantity. Please enter a whole number.", "error");
    return;
  }

  const quantity = Number(qtyRaw);
  if (quantity <= 0) {
    showAlert("enrolAlert", "Invalid quantity. Quantity must be greater than 0.", "error");
    return;
  }

  try {
    const planIndex = findPlanIndexById(planId);
    if (!undoStack.push(planIndex, quantity)) {
      showAlert("enrolAlert", "Maximum plans per enrolment reached (100).", "error");
      return;
    }
    clearAlert("enrolAlert");
    renderCartAndPreview();
    showToast(`Added ${plans[planIndex].planName} × ${quantity}`, "success");
    document.getElementById("planQtyInput").value = "1";
  } catch (err) {
    showAlert("enrolAlert", err.message, "error");
    showToast(err.message, "error");
  }
}

function handleUndo() {
  const removed = undoStack.pop();
  if (!removed) {
    showAlert("enrolAlert", "Nothing to undo — the selection stack is empty.", "info");
    return;
  }
  const plan = plans[removed.planIndex];
  clearAlert("enrolAlert");
  renderCartAndPreview();
  showToast(`Removed ${plan.planName} × ${removed.quantity}`, "info");
}

function handleCompleteEnrolment(event) {
  event.preventDefault();
  const nameInput = document.getElementById("memberName");
  const memberName = nameInput.value.trim();
  const memberType = getSelectedMemberType();
  const items = undoStack.toItems();

  if (!memberName) {
    showAlert("enrolAlert", "Member name cannot be empty.", "error");
    nameInput.focus();
    return;
  }

  if (items.length === 0) {
    showAlert("enrolAlert", "No plans selected. Please add at least one plan before completing enrolment.", "error");
    return;
  }

  // Atomic validation: sum quantities per plan before deducting any slot
  const requiredSlots = new Array(plans.length).fill(0);
  for (let i = 0; i < items.length; i++) {
    requiredSlots[items[i].planIndex] += items[i].quantity;
  }

  try {
    for (let i = 0; i < plans.length; i++) {
      if (requiredSlots[i] > plans[i].slots) {
        throw new SlotsNotAvailableError(
          plans[i].planName,
          requiredSlots[i],
          plans[i].slots
        );
      }
    }

    // Commit slot deductions ONLY after every plan passes validation
    for (let i = 0; i < plans.length; i++) {
      if (requiredSlots[i] > 0) {
        plans[i].slots -= requiredSlots[i];
      }
    }

    enrolmentCounter++;
    const token = enrolmentCounter;
    const enrolment = {
      enrolmentId: `GYM${token}`,
      token,
      trainerGroup: getTrainerGroup(token),
      memberName,
      memberType,
      items,
      issuedAt: new Date().toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
      })
    };

    enrolments.push(enrolment);
    saveState();

    // Reset form & stack
    undoStack.clear();
    nameInput.value = "";
    document.getElementById("planQtyInput").value = "1";

    renderAll();
    renderInvoice(enrolment);
    document.getElementById("billSearchInput").value = enrolment.enrolmentId;
    clearAlert("billSearchAlert");

    const totals = calculateBillTotals(enrolment.items, enrolment.memberType);
    showAlert(
      "enrolAlert",
      `Enrolment successful! ID: ${enrolment.enrolmentId} • Token #${enrolment.token} • Trainer Group ${enrolment.trainerGroup} • Final Total: ${formatCurrency(totals.finalTotal)}`,
      "success"
    );
    showToast(`Confirmed ${enrolment.enrolmentId} (Group ${enrolment.trainerGroup})`, "success");
    document.getElementById("bill").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    showAlert("enrolAlert", err.message, "error");
    showToast("Enrolment rejected. No plan slots were modified.", "error");
  }
}

function searchAndDisplayBill(rawId) {
  const id = rawId.trim();
  if (enrolments.length === 0) {
    document.getElementById("billDisplay").classList.add("hidden");
    showAlert("billSearchAlert", "No enrolments found yet. Complete an enrolment first.", "info");
    return;
  }

  if (!id) {
    document.getElementById("billDisplay").classList.add("hidden");
    showAlert("billSearchAlert", "Enrolment ID cannot be empty.", "error");
    return;
  }

  const found = enrolments.find(
    (e) => e.enrolmentId.toLowerCase() === id.toLowerCase()
  );

  if (!found) {
    document.getElementById("billDisplay").classList.add("hidden");
    showAlert("billSearchAlert", `Enrolment ID "${id}" not found.`, "error");
    return;
  }

  clearAlert("billSearchAlert");
  renderInvoice(found);
}

// Initialization & Event Wiring
function init() {
  loadState();
  renderAll();

  // Category filter pills
  document.getElementById("categoryFilters").addEventListener("click", (e) => {
    const pill = e.target.closest(".pill");
    if (!pill) return;
    activeCategory = pill.dataset.category;
    document.querySelectorAll("#categoryFilters .pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    renderPlans();
  });

  // Sync dropdown and numeric Plan ID input
  document.getElementById("planSelect").addEventListener("change", (e) => {
    document.getElementById("planIdInput").value = e.target.value;
  });

  document.getElementById("planIdInput").addEventListener("input", (e) => {
    const val = e.target.value.trim();
    const select = document.getElementById("planSelect");
    if (plans.some((p) => String(p.planId) === val)) {
      select.value = val;
    }
  });

  // Member type live discount preview
  document.querySelectorAll('input[name="memberType"]').forEach((radio) => {
    radio.addEventListener("change", renderCartAndPreview);
  });

  // Enrolment buttons
  document.getElementById("addPlanBtn").addEventListener("click", handleAddPlan);
  document.getElementById("undoBtn").addEventListener("click", handleUndo);
  document.getElementById("clearCartBtn").addEventListener("click", () => {
    undoStack.clear();
    clearAlert("enrolAlert");
    renderCartAndPreview();
    showToast("Cleared all selected plans", "info");
  });

  document.getElementById("enrolmentForm").addEventListener("submit", handleCompleteEnrolment);

  // Bill search & print
  document.getElementById("billSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    searchAndDisplayBill(document.getElementById("billSearchInput").value);
  });

  document.getElementById("printBillBtn").addEventListener("click", () => {
    window.print();
  });

  // Reset demo data
  document.getElementById("resetDataBtn").addEventListener("click", () => {
    plans = cloneDefaultPlans();
    enrolments = [];
    enrolmentCounter = 0;
    undoStack.clear();
    saveState();
    clearAlert("enrolAlert");
    clearAlert("billSearchAlert");
    document.getElementById("billDisplay").classList.add("hidden");
    document.getElementById("billSearchInput").value = "";
    renderAll();
    showToast("Demo data reset to initial 6 FitLife plans", "info");
  });

  // Mobile navigation toggle
  const navToggle = document.getElementById("navToggle");
  const mainNav = document.getElementById("mainNav");
  navToggle.addEventListener("click", () => {
    const isOpen = mainNav.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  mainNav.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      mainNav.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
    });
  });

  // Scroll spy for active nav highlighting
  const sections = document.querySelectorAll("main section[id]");
  const navLinks = document.querySelectorAll(".main-nav .nav-link");
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute("id");
          navLinks.forEach((link) => {
            link.classList.toggle("active", link.getAttribute("href") === `#${id}`);
          });
        }
      });
    },
    { rootMargin: "-35% 0px -55% 0px" }
  );
  sections.forEach((sec) => observer.observe(sec));
}

document.addEventListener("DOMContentLoaded", init);
