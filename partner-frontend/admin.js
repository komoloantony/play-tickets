"use strict";

const ADMIN_API_BASE = window.PLAY_TICKETS_API_BASE ||
  (window.location.port === "8000" || window.location.port === "8001" ||
    window.location.protocol === "file:"
    ? "http://127.0.0.1:5000"
    : "https://play-tickets.onrender.com");

const accessForm = document.getElementById("admin-access");
const tokenInput = document.getElementById("admin-token");
const message = document.getElementById("admin-message");
const dashboard = document.getElementById("dashboard");
const eventPicker = document.getElementById("event-picker");
const ticketTypeForm = document.getElementById("ticket-type-form");
const ticketTypeEvent = document.getElementById("ticket-type-event");
const ticketTypeName = document.getElementById("ticket-type-name");
const ticketTypePrice = document.getElementById("ticket-type-price");
const ticketTypeCapacity = document.getElementById("ticket-type-capacity");
const addTicketTypeButton = document.getElementById("add-ticket-type");
const ticketTypeMessage = document.getElementById("ticket-type-message");
const metrics = document.getElementById("admin-metrics");
const rows = document.getElementById("reservation-rows");
const emptyReservations = document.getElementById("empty-reservations");
const reservationCount = document.getElementById("reservation-count");
const previousReservationsButton = document.getElementById("previous-reservations");
const nextReservationsButton = document.getElementById("next-reservations");
const inventoryRows = document.getElementById("inventory-rows");
const emptyInventory = document.getElementById("empty-inventory");
const eventDetails = document.getElementById("event-details");
const checkinForm = document.getElementById("ticket-checkin-form");
const ticketCodeInput = document.getElementById("ticket-code");
const checkinSubmit = document.getElementById("checkin-submit");
const checkinMessage = document.getElementById("checkin-message");
const cameraButton = document.getElementById("start-ticket-camera");
const cameraVideo = document.getElementById("ticket-scan-video");
let adminToken = "";
let eventData = [];
let reservationOffset = 0;
const RESERVATION_PAGE_SIZE = 100;
let cameraStream;
let cameraFrame;
let scanning = false;
let isStartingCamera = false;

function setMessage(text, kind = "") {
  message.textContent = text;
  message.className = `admin-message ${kind}`.trim();
}


async function adminRequest(path, options = {}) {
  const response = await fetch(`${ADMIN_API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${adminToken}`
    },
    cache: "no-store"
  });

  const responseText = await response.text();

  let data;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(
      `API returned HTTP ${response.status}. Check the API URL: ${ADMIN_API_BASE}${path}`
    );
  }

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status}).`);
  }

  return data;
}



function setCheckinMessage(text, kind = "") {
  checkinMessage.textContent = text;
  checkinMessage.className = `checkin-message ${kind}`.trim();
}

function stopCameraScanner() {
  scanning = false;
  if (cameraFrame) window.cancelAnimationFrame(cameraFrame);
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
  cameraVideo.srcObject = null;
  cameraVideo.hidden = true;
  cameraButton.textContent = "Scan with camera";
}

async function scanWithCamera() {
  if (isStartingCamera) return;
  if (cameraStream) {
    stopCameraScanner();
    setCheckinMessage("Camera scanning stopped.");
    return;
  }
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
    setCheckinMessage(
      "Camera QR scanning is unavailable in this browser. Use a USB QR scanner or enter the printed ticket code.",
      "error"
    );
    return;
  }

  isStartingCamera = true;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (!formats.includes("qr_code")) {
      setCheckinMessage(
        "This browser cannot read QR codes with its camera. Use a USB QR scanner or enter the printed ticket code.",
        "error"
      );
      return;
    }
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    cameraVideo.srcObject = cameraStream;
    cameraVideo.hidden = false;
    await cameraVideo.play();
    scanning = true;
    cameraButton.textContent = "Stop camera";
    setCheckinMessage("Point the camera at a ticket QR code.");

    const scanFrame = async () => {
      if (!scanning) return;
      try {
        const codes = await detector.detect(cameraVideo);
        if (codes.length > 0) {
          ticketCodeInput.value = codes[0].rawValue;
          stopCameraScanner();
          checkinForm.requestSubmit();
          return;
        }
      } catch (error) {
        stopCameraScanner();
        setCheckinMessage(`Camera scan failed: ${error.message}`, "error");
        return;
      }
      cameraFrame = window.requestAnimationFrame(scanFrame);
    };
    scanFrame();
  } catch (error) {
    stopCameraScanner();
    setCheckinMessage(`Could not start the camera: ${error.message}`, "error");
  } finally {
    isStartingCamera = false;
  }
}

function metric(label, value) {
  const card = document.createElement("article");
  card.className = "metric-card";
  const caption = document.createElement("span");
  caption.textContent = label;
  const total = document.createElement("strong");
  total.textContent = value;
  card.append(caption, total);
  return card;
}

function renderMetrics() {
  const ticketTypes = eventData.flatMap((event) => event.ticket_types || []);
  const sold = ticketTypes.reduce((sum, type) => sum + Number(type.sold || 0), 0);
  const pending = ticketTypes.reduce((sum, type) => sum + Number(type.pending || 0), 0);
  const available = ticketTypes.reduce((sum, type) => sum + Number(type.available || 0), 0);
  const revenue = ticketTypes.reduce((sum, type) => sum + Number(type.sold || 0) * Number(type.price || 0), 0);
  const checkInSummaries = eventData.map((event) => event.check_in_summary || {});
  const checkedIn = checkInSummaries.reduce((sum, summary) => sum + Number(summary.checked_in || 0), 0);
  const notCheckedIn = checkInSummaries.reduce((sum, summary) => sum + Number(summary.not_checked_in || 0), 0);
  const scannedYesterday = checkInSummaries.reduce((sum, summary) => sum + Number(summary.scanned_yesterday || 0), 0);
  const yesterdayDate = checkInSummaries.find((summary) => summary.scanned_yesterday_date)?.scanned_yesterday_date;
  const yesterdayLabel = yesterdayDate
    ? new Date(`${yesterdayDate}T12:00:00`).toLocaleDateString()
    : "yesterday";
  metrics.replaceChildren(
    metric("Events", String(eventData.length)),
    metric("Tickets sold", String(sold)),
    metric("Pending holds", String(pending)),
    metric("Confirmed sales · KSh", revenue.toLocaleString()),
    metric("Tickets checked in", String(checkedIn)),
    metric("Not checked in", String(notCheckedIn)),
    metric(`First check-ins · ${yesterdayLabel}`, String(scannedYesterday))
  );
  return available;
}

function renderInventory() {
  const selectedEvent = eventData.find((event) => String(event.id) === eventPicker.value);
  const ticketTypes = selectedEvent?.ticket_types || [];
  inventoryRows.replaceChildren();
  emptyInventory.hidden = ticketTypes.length > 0;
  if (selectedEvent) {
    eventDetails.textContent = `${selectedEvent.venue || "Venue not set"} · ${formatDate(selectedEvent.starts_at)}`;
  } else {
    eventDetails.textContent = "";
  }
  ticketTypes.forEach((type) => {
    const row = document.createElement("tr");
    [
      type.name,
      `KSh ${Number(type.price || 0).toLocaleString()}`,
      type.capacity,
      type.sold,
      type.checked_in ?? "—",
      type.not_checked_in ?? "—",
      type.pending,
      type.available
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    inventoryRows.append(row);
  });
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatDateInNairobi(value) {
  if (!value) return "time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi"
  }).format(date);
}

async function loadReservations() {
  const eventId = eventPicker.value;
  if (!eventId) {
    rows.replaceChildren();
    emptyReservations.hidden = false;
    reservationCount.textContent = "";
    previousReservationsButton.disabled = true;
    nextReservationsButton.disabled = true;
    return;
  }
  const data = await adminRequest(
    `/api/v1/admin/events/${encodeURIComponent(eventId)}/reservations?limit=${RESERVATION_PAGE_SIZE}&offset=${reservationOffset}`
  );
  const total = Number(data.pagination.total || 0);
  if (reservationOffset > 0 && reservationOffset >= total) {
    reservationOffset = total === 0
      ? 0
      : Math.floor((total - 1) / RESERVATION_PAGE_SIZE) * RESERVATION_PAGE_SIZE;
    return loadReservations();
  }
  rows.replaceChildren();
  emptyReservations.hidden = data.reservations.length > 0;
  data.reservations.forEach((reservation) => {
    const row = document.createElement("tr");
    const buyer = document.createElement("td");
    buyer.textContent = reservation.buyer_name;
    const buyerEmail = document.createElement("small");
    buyerEmail.textContent = reservation.buyer_email;
    buyer.append(buyerEmail);
    const ticket = document.createElement("td");
    ticket.textContent = `${reservation.quantity} × ${reservation.ticket_type}`;
    const ticketScanTimes = document.createElement("td");
    const reservationTickets = reservation.tickets || [];
    if (!Array.isArray(reservation.tickets)) {
      ticketScanTimes.textContent = "Scan timestamps unavailable";
    } else if (reservationTickets.length === 0) {
      ticketScanTimes.textContent = "No tickets issued";
    } else {
      reservationTickets.forEach((issuedTicket) => {
        const scanTime = document.createElement("small");
        const scanStatus = issuedTicket.status === "checked_in"
          ? `Scanned ${formatDateInNairobi(issuedTicket.checked_in_at)}`
          : "Not scanned";
        scanTime.textContent = `#${issuedTicket.ticket_number} ${issuedTicket.ticket_type || reservation.ticket_type}: ${scanStatus}`;
        ticketScanTimes.append(scanTime);
      });
    }
    const payment = document.createElement("td");
    payment.textContent = reservation.payment_provider === "manual_mpesa"
      ? "M-Pesa · Pochi la Biashara"
      : `${reservation.payment_provider || "—"} · ${reservation.payment_phone || "—"}`;
    const amount = document.createElement("td");
    amount.textContent = `${reservation.payment_currency || "KES"} ${Number(reservation.payment_amount || 0).toLocaleString()}`;
    const status = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `status-pill ${reservation.status}`;
    badge.textContent = reservation.status;
    status.append(badge);
    if (reservation.status === "confirmed") {
      const emailStatus = document.createElement("small");
      emailStatus.textContent = `Ticket email: ${reservation.ticket_email_status}`;
      if (reservation.ticket_email_error) {
        emailStatus.title = reservation.ticket_email_error;
      }
      status.append(emailStatus);
    }
    const receipt = document.createElement("td");
    if (reservation.manual_transaction_code) {
      receipt.textContent = reservation.manual_transaction_code;
    } else {
      receipt.textContent = "—";
    }
    const canReviewPayment =
      reservation.payment_provider === "manual_mpesa" &&
      ["pending", "expired"].includes(reservation.status) &&
      reservation.payment_status === "submitted";
    const canRejectConfirmedPayment =
      reservation.payment_provider === "manual_mpesa" &&
      reservation.status === "confirmed" &&
      reservation.payment_status === "succeeded";
    if (canReviewPayment || canRejectConfirmedPayment) {
      const actions = document.createElement("div");
      actions.className = "payment-review-actions";
      if (reservation.status === "expired") {
        const lateNote = document.createElement("small");
        lateNote.textContent = "Late payment: tickets are not held; approval depends on availability.";
        receipt.append(lateNote);
      }
      const decisions = canRejectConfirmedPayment ? ["reject"] : ["approve", "reject"];
      for (const decision of decisions) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `payment-review-button ${decision}`;
        button.textContent = canRejectConfirmedPayment ? "Reject confirmed" : decision === "approve" ? "Approve" : "Reject";
        button.addEventListener("click", () => reviewManualPayment(reservation, decision));
        actions.append(button);
      }
      receipt.append(actions);
    }
    if (
      reservation.status === "confirmed" &&
      reservation.ticket_email_status !== "sent" &&
      reservation.ticket_email_status !== "sending"
    ) {
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.className = "payment-review-button";
      retryButton.textContent = "Retry ticket email";
      retryButton.addEventListener("click", () => retryTicketEmail(reservation));
      receipt.append(retryButton);
    }
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "payment-review-button delete-reservation-button";
    deleteButton.textContent = "Delete reservation";
    deleteButton.addEventListener("click", () => deleteReservation(reservation, eventId));
    receipt.append(deleteButton);
    const created = document.createElement("td");
    created.textContent = formatDate(reservation.created_at);
    row.append(buyer, ticket, ticketScanTimes, payment, amount, status, receipt, created);
    rows.append(row);
  });
  const start = total === 0 ? 0 : reservationOffset + 1;
  const end = Math.min(reservationOffset + data.reservations.length, total);
  const currentPage = Math.floor(reservationOffset / RESERVATION_PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / RESERVATION_PAGE_SIZE));
  reservationCount.textContent = total
    ? `Showing ${start}–${end} of ${total} reservations · Page ${currentPage} of ${pageCount}`
    : "No reservations to show.";
  previousReservationsButton.disabled = reservationOffset === 0;
  nextReservationsButton.disabled = reservationOffset + RESERVATION_PAGE_SIZE >= total;
}

async function deleteReservation(reservation, eventId) {
  const summary = `${reservation.buyer_name} · ${reservation.quantity} ticket(s) · ${reservation.status}`;
  const confirmed = window.confirm(
    `Permanently delete reservation #${reservation.id} for ${summary}? This also removes its tickets and cannot be undone. Deleting a confirmed reservation does not refund or reverse any payment.`
  );
  if (!confirmed) return;

  let confirmation = "DELETE";
  if (reservation.status === "confirmed") {
    const reference = String(reservation.payment_reference || "");
    if (!reference) {
      setMessage("This confirmed reservation has no payment reference, so it cannot be safely deleted from the dashboard.", "error");
      return;
    }
    const typedReference = window.prompt(
      `This reservation is confirmed. To invalidate its tickets and permanently delete it, type its payment reference exactly:\n${reference}`
    );
    if (typedReference !== reference) return;
    confirmation = typedReference;
  }

  try {
    await adminRequest(
      `/api/v1/admin/events/${encodeURIComponent(eventId)}/reservations/${encodeURIComponent(reservation.id)}`,
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation })
      }
    );
    await loadDashboard();
    setMessage(`Reservation #${reservation.id} was permanently deleted.`, "success");
  } catch (error) {
    setMessage(error.message, "error");
  }
}

async function reviewManualPayment(reservation, decision) {
  if (
    decision === "reject" &&
    !window.confirm(
      reservation.status === "expired"
        ? "Reject this late payment? If the M-Pesa payment was received, arrange a refund."
        : reservation.status === "confirmed"
          ? "Reject this confirmed payment? The issued tickets will be invalidated and the ticket capacity will be released. Arrange a refund if the payment was valid."
          : "Reject this payment and release the held tickets?"
    )
  ) {
    return;
  }
  try {
    const result = await adminRequest(
      `/api/v1/admin/payments/${encodeURIComponent(reservation.payment_reference)}/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision })
      }
    );
    setMessage(
      decision === "approve"
        ? result.ticket_email_status === "sent"
          ? "Payment approved, tickets issued, and ticket email sent."
          : "Payment approved and tickets issued, but the ticket email was not sent. Retry it from the reservation row."
        : reservation.status === "confirmed"
          ? "Confirmed payment rejected. Issued tickets were invalidated and capacity released. Arrange a refund if the payment was valid."
          : reservation.status === "expired"
          ? "Late payment rejected. Arrange a refund if the transaction was valid."
          : "Payment rejected and ticket hold released.",
      "success"
    );
    await loadDashboard();
  } catch (error) {
    setMessage(error.message, "error");
  }
}

async function retryTicketEmail(reservation) {
  try {
    await adminRequest(
      `/api/v1/admin/payments/${encodeURIComponent(reservation.payment_reference)}/ticket-email`,
      { method: "POST" }
    );
    setMessage("Ticket email sent successfully.", "success");
    await loadDashboard();
  } catch (error) {
    setMessage(error.message, "error");
    await loadDashboard();
  }
}

async function loadDashboard() {
  setMessage("Loading private event data…");
  try {
    const data = await adminRequest("/api/v1/admin/events");
    eventData = data.events || [];
    const selected = eventPicker.value;
    const selectedTicketEvent = ticketTypeEvent.value;
    eventPicker.replaceChildren();
    ticketTypeEvent.replaceChildren();
    eventData.forEach((event) => {
      const option = new Option(event.name, String(event.id));
      eventPicker.add(option);
      ticketTypeEvent.add(new Option(event.name, String(event.id)));
    });
    if (eventData.some((event) => String(event.id) === selected)) eventPicker.value = selected;
    if (eventData.some((event) => String(event.id) === selectedTicketEvent)) {
      ticketTypeEvent.value = selectedTicketEvent;
    } else {
      ticketTypeEvent.value = eventPicker.value;
    }
    ticketTypeEvent.disabled = eventData.length === 0;
    addTicketTypeButton.disabled = eventData.length === 0;
    const available = renderMetrics();
    dashboard.hidden = false;
    renderInventory();
    await loadReservations();
    setMessage(`Dashboard updated. ${available} tickets available across all events.`, "success");
  } catch (error) {
    if (error.message.includes("admin token")) {
      adminToken = "";
      dashboard.hidden = true;
    }
    setMessage(error.message, "error");
  }
}

accessForm.addEventListener("submit", (event) => {
  event.preventDefault();
  adminToken = tokenInput.value.trim();
  tokenInput.value = "";
  if (adminToken) loadDashboard();
});
eventPicker.addEventListener("change", () => {
  reservationOffset = 0;
  renderInventory();
  loadReservations().catch((error) => setMessage(error.message, "error"));
});
previousReservationsButton.addEventListener("click", () => {
  reservationOffset = Math.max(0, reservationOffset - RESERVATION_PAGE_SIZE);
  loadReservations().catch((error) => setMessage(error.message, "error"));
});
nextReservationsButton.addEventListener("click", () => {
  reservationOffset += RESERVATION_PAGE_SIZE;
  loadReservations().catch((error) => setMessage(error.message, "error"));
});
ticketTypeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!ticketTypeForm.reportValidity() || !ticketTypeEvent.value) return;

  addTicketTypeButton.disabled = true;
  ticketTypeMessage.textContent = "Adding ticket category…";
  ticketTypeMessage.className = "ticket-type-message";
  try {
    const eventId = ticketTypeEvent.value;
    const eventName = eventData.find((item) => String(item.id) === eventId)?.name;
    const data = await adminRequest(
      `/api/v1/events/${encodeURIComponent(eventId)}/ticket-types`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: ticketTypeName.value.trim(),
          price: Number(ticketTypePrice.value),
          capacity: Number(ticketTypeCapacity.value)
        })
      }
    );
    ticketTypeMessage.textContent =
      `Added ${data.ticket_type.name} to ${eventName}. It will appear on the event page.`;
    ticketTypeMessage.className = "ticket-type-message success";
    await loadDashboard();
  } catch (error) {
    ticketTypeMessage.textContent = error.message;
    ticketTypeMessage.className = "ticket-type-message error";
  } finally {
    addTicketTypeButton.disabled = eventData.length === 0;
  }
});
document.getElementById("refresh-dashboard").addEventListener("click", loadDashboard);
checkinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const ticketCode = ticketCodeInput.value.trim().toUpperCase();
  checkinSubmit.disabled = true;
  setCheckinMessage("Validating ticket…");
  try {
    const data = await adminRequest("/api/v1/admin/tickets/check-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_code: ticketCode })
    });
    setCheckinMessage(
      `Checked in: ${data.ticket.buyer_name} · ${data.ticket.ticket_type} · ${data.ticket.event_name}.`,
      "success"
    );
    ticketCodeInput.value = "";
    ticketCodeInput.focus();
    await loadDashboard();
  } catch (error) {
    setCheckinMessage(error.message, "error");
    ticketCodeInput.select();
  } finally {
    checkinSubmit.disabled = false;
  }
});
cameraButton.addEventListener("click", scanWithCamera);
window.addEventListener("pagehide", stopCameraScanner);
