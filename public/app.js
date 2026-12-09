'use strict';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const currencyFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const longDateFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const state = {
  events: {},
  settings: { hourlyRate: 10, nightPlus: 0.5 },
  salaries: [],
};

const now = startOfDay(new Date());
let viewDate = new Date(now.getFullYear(), now.getMonth(), 1);
let activeDateKey = null;
let editingEventId = null;
let pendingDeleteId = null;
let settingsTimer = null;
let toastTimer = null;
let salarySyncQueue = Promise.resolve();

const elements = {
  themeToggle: document.getElementById('themeToggle'),
  themeLabel: document.getElementById('themeLabel'),
  metaTheme: document.querySelector('meta[name="theme-color"]'),
  prevMonth: document.getElementById('prevMonth'),
  nextMonth: document.getElementById('nextMonth'),
  monthLabel: document.getElementById('monthLabel'),
  calendarGrid: document.getElementById('calendarGrid'),
  hourlyRate: document.getElementById('hourlyRate'),
  nightPlus: document.getElementById('nightPlus'),
  hoursMonth: document.getElementById('hoursMonth'),
  hoursMonthRange: document.getElementById('hoursMonthRange'),
  hoursPeriod: document.getElementById('hoursPeriod'),
  hoursPeriodRange: document.getElementById('hoursPeriodRange'),
  salaryForecast: document.getElementById('salaryForecast'),
  salaryCutoff: document.getElementById('salaryCutoff'),
  breakdownBase: document.getElementById('breakdownBase'),
  breakdownNight: document.getElementById('breakdownNight'),
  breakdownNightHours: document.getElementById('breakdownNightHours'),
  breakdownTotal: document.getElementById('breakdownTotal'),
  periodNote: document.getElementById('periodNote'),
  historyCount: document.getElementById('historyCount'),
  salaryTableBody: document.getElementById('salaryTableBody'),
  dayDialog: document.getElementById('dayDialog'),
  closeDialog: document.getElementById('closeDialog'),
  dialogDate: document.getElementById('dialogDate'),
  dialogSummary: document.getElementById('dialogSummary'),
  dayEvents: document.getElementById('dayEvents'),
  eventForm: document.getElementById('eventForm'),
  eventId: document.getElementById('eventId'),
  eventName: document.getElementById('eventName'),
  eventPlace: document.getElementById('eventPlace'),
  eventStart: document.getElementById('eventStart'),
  eventEnd: document.getElementById('eventEnd'),
  formError: document.getElementById('formError'),
  cancelEdit: document.getElementById('cancelEdit'),
  submitEvent: document.getElementById('submitEvent'),
  deleteDialog: document.getElementById('deleteDialog'),
  deleteDialogText: document.getElementById('deleteDialogText'),
  cancelDelete: document.getElementById('cancelDelete'),
  confirmDelete: document.getElementById('confirmDelete'),
  toast: document.getElementById('toast'),
};

/* -------------------------------------------------------------------------- */
/* Utilidades de fecha y formato                                              */
/* -------------------------------------------------------------------------- */

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, amount) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatCurrency(value) {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0);
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  if (total === 0) return '0h';
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function formatMonthRange(start, end) {
  const startMonth = SHORT_MONTHS[start.getMonth()];
  const endMonth = SHORT_MONTHS[end.getMonth()];
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();

  if (startYear !== endYear) {
    return `${start.getDate()} ${startMonth} ${startYear} – ${end.getDate()} ${endMonth} ${endYear}`;
  }

  return `${start.getDate()} ${startMonth} – ${end.getDate()} ${endMonth} ${endYear}`;
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* Cálculo de turnos                                                          */
/* -------------------------------------------------------------------------- */

function parseTime(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function shiftInfo(event) {
  const start = parseTime(event.start);
  let end = parseTime(event.end);
  if (end <= start) end += 24 * 60;
  return { start, end, minutes: end - start };
}

function overlapMinutes(start, end, rangeStart, rangeEnd) {
  return Math.max(0, Math.min(end, rangeEnd) - Math.max(start, rangeStart));
}

function nightMinutesForShift(start, end) {
  let total = 0;
  const firstDay = Math.floor(start / 1440);
  const lastDay = Math.floor((end - 1) / 1440);

  for (let day = firstDay; day <= lastDay; day += 1) {
    const dayStart = day * 1440;
    total += overlapMinutes(start, end, dayStart, dayStart + 6 * 60);
    total += overlapMinutes(start, end, dayStart + 22 * 60, dayStart + 1440);
  }

  return total;
}

function dayEvents(key) {
  const events = state.events[key];
  return Array.isArray(events) ? events : [];
}

function sumRange(start, endInclusive) {
  const totals = {
    minutes: 0,
    nightMinutes: 0,
    basePay: 0,
    nightPay: 0,
    total: 0,
  };

  const last = startOfDay(endInclusive);
  for (let cursor = startOfDay(start); cursor <= last; cursor = addDays(cursor, 1)) {
    for (const event of dayEvents(dateKey(cursor))) {
      const { start: shiftStart, end: shiftEnd, minutes } = shiftInfo(event);
      totals.minutes += minutes;
      totals.nightMinutes += nightMinutesForShift(shiftStart, shiftEnd);
    }
  }

  totals.basePay = roundMoney((totals.minutes / 60) * state.settings.hourlyRate);
  totals.nightPay = roundMoney((totals.nightMinutes / 60) * state.settings.nightPlus);
  totals.total = roundMoney(totals.basePay + totals.nightPay);

  return totals;
}

function periodEndForDate(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  return day >= 15 ? new Date(year, month + 1, 15) : new Date(year, month, 15);
}

function currentPeriod(date = now) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  if (day >= 15) {
    return {
      start: new Date(year, month, 15),
      end: new Date(year, month + 1, 15),
    };
  }

  return {
    start: new Date(year, month - 1, 15),
    end: new Date(year, month, 15),
  };
}

function periodStartForEnd(end) {
  return new Date(end.getFullYear(), end.getMonth() - 1, end.getDate());
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new Error(payload?.error || 'No se pudo completar la operación.');
  }

  return payload;
}

/* -------------------------------------------------------------------------- */
/* Tema                                                                       */
/* -------------------------------------------------------------------------- */

function applyTheme(theme) {
  const nextTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = nextTheme;
  elements.themeLabel.textContent = nextTheme === 'dark' ? 'Modo claro' : 'Modo oscuro';
  elements.themeToggle.setAttribute(
    'aria-label',
    nextTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro',
  );
  if (elements.metaTheme) {
    elements.metaTheme.setAttribute('content', nextTheme === 'dark' ? '#08080a' : '#f5f5f3');
  }
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem('izanagi-theme', next);
  } catch {
    /* Sin persistencia de tema disponible. */
  }
}

/* -------------------------------------------------------------------------- */
/* Calendario                                                                 */
/* -------------------------------------------------------------------------- */

function buildDayCell(date) {
  const key = dateKey(date);
  const events = dayEvents(key);
  const totalMinutes = events.reduce((sum, event) => sum + shiftInfo(event).minutes, 0);
  const isToday = sameDay(date, now);
  const isWeekend = date.getDay() === 0 || date.getDay() === 6;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'day-cell';
  button.dataset.date = key;
  button.setAttribute('role', 'gridcell');

  if (isWeekend) button.classList.add('day-cell--weekend');
  if (isToday) button.classList.add('is-today');
  if (events.length > 0) button.classList.add('has-events');

  const dayNumber = document.createElement('span');
  dayNumber.className = 'day-number';
  dayNumber.textContent = String(date.getDate());

  const hours = document.createElement('span');
  hours.className = 'day-hours';

  if (events.length > 0) {
    hours.append(document.createTextNode(formatDuration(totalMinutes)));
    const word = document.createElement('span');
    word.className = 'hours-word';
    word.textContent = ' trabajadas';
    hours.append(word);
  }

  button.append(dayNumber, hours);

  const labelParts = [
    `${date.getDate()} de ${MONTHS[date.getMonth()]}`,
    events.length === 1 ? '1 turno' : `${events.length} turnos`,
  ];
  if (events.length > 0) labelParts.push(`${formatDuration(totalMinutes)} trabajadas`);
  button.setAttribute('aria-label', labelParts.join(', '));

  return button;
}

function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  elements.monthLabel.textContent = `${capitalize(MONTHS[month])} ${year}`;

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = (firstDay.getDay() + 6) % 7;

  const fragment = document.createDocumentFragment();

  for (let index = 0; index < leadingBlanks; index += 1) {
    const blank = document.createElement('div');
    blank.className = 'day-blank';
    blank.setAttribute('aria-hidden', 'true');
    fragment.append(blank);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    fragment.append(buildDayCell(new Date(year, month, day)));
  }

  elements.calendarGrid.replaceChildren(fragment);
}

/* -------------------------------------------------------------------------- */
/* Ajustes                                                                    */
/* -------------------------------------------------------------------------- */

function settingsFromInputs() {
  const hourlyRate = Number.parseFloat(elements.hourlyRate.value);
  const nightPlus = Number.parseFloat(elements.nightPlus.value);

  if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 100000) return null;
  if (!Number.isFinite(nightPlus) || nightPlus < 0 || nightPlus > 100000) return null;

  return {
    hourlyRate: roundMoney(hourlyRate),
    nightPlus: roundMoney(nightPlus),
  };
}

function syncSettingsInputs() {
  elements.hourlyRate.value = Number(state.settings.hourlyRate).toFixed(2);
  elements.nightPlus.value = Number(state.settings.nightPlus).toFixed(2);
}

function handleSettingsInput() {
  const parsed = settingsFromInputs();
  if (!parsed) return;

  state.settings = parsed;
  updateDashboard();
  renderCalendar();

  clearTimeout(settingsTimer);
  settingsTimer = window.setTimeout(async () => {
    try {
      const payload = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: state.settings }),
      });
      state.settings = payload.settings;
      updateDashboard();
      renderCalendar();
      await syncSalaries();
    } catch (error) {
      showToast(error.message);
    }
  }, 650);
}

/* -------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* -------------------------------------------------------------------------- */

function renderSalaryTable() {
  const sorted = [...state.salaries]
    .filter((entry) => entry && entry.periodoFin)
    .sort((a, b) => b.periodoFin.localeCompare(a.periodoFin));

  elements.historyCount.textContent =
    sorted.length === 1 ? '1 registro' : `${sorted.length} registros`;

  if (sorted.length === 0) {
    const row = document.createElement('tr');
    row.className = 'empty-row';
    const cell = document.createElement('td');
    cell.colSpan = 2;
    cell.textContent = 'Aún no hay sueldos registrados. Añade turnos y aparecerán aquí.';
    row.append(cell);
    elements.salaryTableBody.replaceChildren(row);
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const entry of sorted.slice(0, 10)) {
    const row = document.createElement('tr');
    const monthCell = document.createElement('td');
    const month = document.createElement('span');
    month.className = 'salary-month';
    month.textContent = entry.mes;

    const period = document.createElement('span');
    period.className = 'salary-period';
    const end = parseDateKey(entry.periodoFin);
    period.textContent = formatMonthRange(periodStartForEnd(end), end);

    monthCell.append(month, period);

    const amountCell = document.createElement('td');
    amountCell.className = 'is-numeric';
    const amount = document.createElement('span');
    amount.className = 'salary-amount';
    amount.textContent = formatCurrency(entry.sueldo);
    amountCell.append(amount);

    row.append(monthCell, amountCell);
    fragment.append(row);
  }

  elements.salaryTableBody.replaceChildren(fragment);
}

function updateDashboard() {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const period = currentPeriod(now);

  const monthTotals = sumRange(monthStart, monthEnd);
  const periodTotals = sumRange(period.start, addDays(period.end, -1));
  const forecastTotals = sumRange(period.start, now);

  elements.hoursMonth.textContent = formatDuration(monthTotals.minutes);
  elements.hoursMonthRange.textContent = `1 – ${monthEnd.getDate()} de ${MONTHS[monthStart.getMonth()]}`;

  elements.hoursPeriod.textContent = formatDuration(periodTotals.minutes);
  elements.hoursPeriodRange.textContent = formatMonthRange(period.start, period.end);

  elements.salaryForecast.textContent = formatCurrency(forecastTotals.total);
  elements.salaryCutoff.textContent = `Calculado hasta hoy, ${now.getDate()} ${SHORT_MONTHS[now.getMonth()]}`;

  elements.breakdownBase.textContent = formatCurrency(forecastTotals.basePay);
  elements.breakdownNight.textContent = formatCurrency(forecastTotals.nightPay);
  elements.breakdownNightHours.textContent = formatDuration(forecastTotals.nightMinutes);
  elements.breakdownTotal.textContent = formatCurrency(forecastTotals.total);

  elements.periodNote.textContent = `${formatMonthRange(period.start, period.end)} · actualizado hoy`;
}

/* -------------------------------------------------------------------------- */
/* Historial de sueldos                                                       */
/* -------------------------------------------------------------------------- */

function buildSalaryRecords() {
  const current = currentPeriod(now);
  const currentEndKey = dateKey(current.end);
  const periodEnds = new Set();
  const existing = new Map(state.salaries.map((entry) => [entry.periodoFin, entry]));

  for (const [key, events] of Object.entries(state.events)) {
    if (!Array.isArray(events) || events.length === 0) continue;
    const endKey = dateKey(periodEndForDate(parseDateKey(key)));
    if (endKey <= currentEndKey) periodEnds.add(endKey);
  }

  const records = [];

  for (const endKey of [...periodEnds].sort()) {
    const isCurrent = endKey === currentEndKey;
    const existingRecord = existing.get(endKey);

    // Los periodos cerrados y finalizados se conservan tal y como quedaron.
    if (!isCurrent && existingRecord?.cerrado === true) continue;

    const end = parseDateKey(endKey);
    const start = periodStartForEnd(end);
    const rangeEnd = isCurrent ? now : addDays(end, -1);

    if (rangeEnd < start) continue;

    const totals = sumRange(start, rangeEnd);

    // Se actualiza un registro existente aunque se quede a cero; no se crean
    // registros nuevos si el periodo no tiene horas.
    if (totals.minutes <= 0 && !existingRecord) continue;

    records.push({
      periodoFin: endKey,
      mes: `${capitalize(MONTHS[end.getMonth()])} ${end.getFullYear()}`,
      sueldo: totals.total,
      cerrado: !isCurrent,
    });
  }

  return records;
}

function syncSalaries() {
  const run = async () => {
    try {
      const payload = await api('/api/salaries/sync', {
        method: 'POST',
        body: JSON.stringify({ records: buildSalaryRecords() }),
      });
      state.salaries = Array.isArray(payload.salaries) ? payload.salaries : [];
      renderSalaryTable();
    } catch (error) {
      showToast(`No se pudo guardar el historial: ${error.message}`);
    }
  };

  salarySyncQueue = salarySyncQueue.then(run, run);
  return salarySyncQueue;
}

/* -------------------------------------------------------------------------- */
/* Diálogo de día                                                            */
/* -------------------------------------------------------------------------- */

function showFormError(message) {
  elements.formError.textContent = message;
  elements.formError.hidden = false;
}

function clearFormError() {
  elements.formError.textContent = '';
  elements.formError.hidden = true;
}

function resetEventForm() {
  elements.eventForm.reset();
  elements.eventId.value = '';
  editingEventId = null;
  elements.submitEvent.textContent = 'Añadir turno';
  elements.cancelEdit.hidden = true;
  clearFormError();
}

function renderDialog() {
  if (!activeDateKey) return;

  const date = parseDateKey(activeDateKey);
  const events = [...dayEvents(activeDateKey)].sort(
    (a, b) => shiftInfo(a).start - shiftInfo(b).start,
  );
  const totalMinutes = events.reduce((sum, event) => sum + shiftInfo(event).minutes, 0);
  const nightMinutes = events.reduce((sum, event) => {
    const { start, end } = shiftInfo(event);
    return sum + nightMinutesForShift(start, end);
  }, 0);

  elements.dialogDate.textContent = capitalize(longDateFormatter.format(date));

  if (events.length === 0) {
    elements.dialogSummary.textContent = 'Sin turnos registrados';
  } else {
    const summaryParts = [
      events.length === 1 ? '1 turno' : `${events.length} turnos`,
      `${formatDuration(totalMinutes)} trabajadas`,
    ];
    if (nightMinutes > 0) summaryParts.push(`${formatDuration(nightMinutes)} nocturnas`);
    elements.dialogSummary.textContent = summaryParts.join(' · ');
  }

  if (events.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-day';
    empty.textContent = 'Este día todavía no tiene turnos. Añade el primero abajo.';
    elements.dayEvents.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const event of events) {
    const info = shiftInfo(event);
    const item = document.createElement('article');
    item.className = 'day-event';

    const main = document.createElement('div');
    main.className = 'day-event__main';

    const name = document.createElement('h4');
    name.className = 'day-event__name';
    name.textContent = event.name;

    const meta = document.createElement('p');
    meta.className = 'day-event__meta';
    const parts = [`${event.start} – ${event.end}`, event.place];
    const night = nightMinutesForShift(info.start, info.end);
    if (night > 0) parts.push(`${formatDuration(night)} nocturnas`);
    meta.textContent = parts.join(' · ');

    main.append(name, meta);

    const side = document.createElement('div');
    side.className = 'day-event__side';

    const chip = document.createElement('span');
    chip.className = 'time-chip';
    chip.textContent = formatDuration(info.minutes);

    const actions = document.createElement('div');
    actions.className = 'event-actions';

    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'mini-btn';
    editButton.dataset.action = 'edit';
    editButton.dataset.id = event.id;
    editButton.title = 'Editar turno';
    editButton.setAttribute('aria-label', `Editar ${event.name}`);
    editButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'mini-btn mini-btn--danger';
    deleteButton.dataset.action = 'delete';
    deleteButton.dataset.id = event.id;
    deleteButton.title = 'Eliminar turno';
    deleteButton.setAttribute('aria-label', `Eliminar ${event.name}`);
    deleteButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    actions.append(editButton, deleteButton);
    side.append(chip, actions);
    item.append(main, side);
    fragment.append(item);
  }

  elements.dayEvents.replaceChildren(fragment);
}

function openDay(key) {
  activeDateKey = key;
  resetEventForm();
  renderDialog();

  if (elements.dayDialog.open) {
    elements.dayDialog.close();
  }
  elements.dayDialog.showModal();
}

function editEvent(id) {
  const event = dayEvents(activeDateKey).find((item) => item.id === id);
  if (!event) return;

  editingEventId = id;
  elements.eventId.value = id;
  elements.eventName.value = event.name;
  elements.eventPlace.value = event.place;
  elements.eventStart.value = event.start;
  elements.eventEnd.value = event.end;
  elements.submitEvent.textContent = 'Guardar cambios';
  elements.cancelEdit.hidden = false;
  clearFormError();
  elements.eventName.focus();
  elements.eventForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function persistEvents(events) {
  const payload = await api('/api/events', {
    method: 'PUT',
    body: JSON.stringify({ events }),
  });
  state.events = payload.events;
}

function requestDeleteEvent(id) {
  const event = dayEvents(activeDateKey).find((item) => item.id === id);
  if (!event) return;

  pendingDeleteId = id;
  elements.deleteDialogText.textContent = `Se eliminará “${event.name}” del calendario. Esta acción no se puede deshacer.`;
  elements.deleteDialog.showModal();
}

async function deleteEvent(id) {
  const event = dayEvents(activeDateKey).find((item) => item.id === id);
  if (!event) return;

  const events = structuredClone(state.events);
  events[activeDateKey] = (events[activeDateKey] || []).filter((item) => item.id !== id);
  if (events[activeDateKey].length === 0) delete events[activeDateKey];

  try {
    await persistEvents(events);
    if (editingEventId === id) resetEventForm();
    renderCalendar();
    renderDialog();
    updateDashboard();
    showToast('Turno eliminado');
    await syncSalaries();
  } catch (error) {
    showToast(error.message);
  }
}

async function handleEventSubmit(event) {
  event.preventDefault();
  clearFormError();

  const name = elements.eventName.value.trim();
  const place = elements.eventPlace.value.trim();
  const start = elements.eventStart.value;
  const end = elements.eventEnd.value;

  if (!name || !place || !start || !end) {
    showFormError('Completa todos los campos: nombre, lugar, entrada y salida.');
    if (!name) elements.eventName.focus();
    else if (!place) elements.eventPlace.focus();
    else if (!start) elements.eventStart.focus();
    else elements.eventEnd.focus();
    return;
  }

  if (start === end) {
    showFormError('La hora de entrada y la de salida no pueden ser iguales.');
    elements.eventEnd.focus();
    return;
  }

  const wasEditing = Boolean(editingEventId);
  const id = editingEventId || createId();
  const newEvent = { id, name, place, start, end };

  const events = structuredClone(state.events);
  const list = Array.isArray(events[activeDateKey]) ? events[activeDateKey] : [];

  if (wasEditing) {
    const index = list.findIndex((item) => item.id === id);
    if (index >= 0) list[index] = newEvent;
    else list.push(newEvent);
  } else {
    list.push(newEvent);
  }

  events[activeDateKey] = list;

  elements.submitEvent.disabled = true;

  try {
    await persistEvents(events);
    resetEventForm();
    renderCalendar();
    renderDialog();
    updateDashboard();
    showToast(wasEditing ? 'Turno actualizado' : 'Turno añadido');
    await syncSalaries();
  } catch (error) {
    showFormError(error.message);
  } finally {
    elements.submitEvent.disabled = false;
  }
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `ev-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/* -------------------------------------------------------------------------- */
/* Avisos                                                                     */
/* -------------------------------------------------------------------------- */

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove('is-visible');
  }, 2800);
}

/* -------------------------------------------------------------------------- */
/* Eventos de interfaz                                                        */
/* -------------------------------------------------------------------------- */

function bindEvents() {
  elements.themeToggle.addEventListener('click', toggleTheme);

  elements.prevMonth.addEventListener('click', () => {
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
    renderCalendar();
  });

  elements.nextMonth.addEventListener('click', () => {
    viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
    renderCalendar();
  });

  elements.calendarGrid.addEventListener('click', (event) => {
    const cell = event.target.closest('.day-cell');
    if (cell?.dataset.date) openDay(cell.dataset.date);
  });

  elements.hourlyRate.addEventListener('input', handleSettingsInput);
  elements.nightPlus.addEventListener('input', handleSettingsInput);

  for (const input of [elements.hourlyRate, elements.nightPlus]) {
    input.addEventListener('blur', () => {
      if (!settingsFromInputs()) {
        syncSettingsInputs();
        showToast('Introduce un importe válido.');
      }
    });
  }

  elements.closeDialog.addEventListener('click', () => elements.dayDialog.close());

  elements.dayDialog.addEventListener('click', (event) => {
    if (event.target === elements.dayDialog) elements.dayDialog.close();
  });

  elements.dayDialog.addEventListener('close', () => {
    if (elements.deleteDialog.open) elements.deleteDialog.close();
    resetEventForm();
    activeDateKey = null;
  });

  elements.dayEvents.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    if (button.dataset.action === 'edit') editEvent(button.dataset.id);
    if (button.dataset.action === 'delete') requestDeleteEvent(button.dataset.id);
  });

  elements.cancelDelete.addEventListener('click', () => elements.deleteDialog.close());

  elements.confirmDelete.addEventListener('click', async () => {
    const id = pendingDeleteId;
    elements.deleteDialog.close();
    if (id) await deleteEvent(id);
  });

  elements.deleteDialog.addEventListener('click', (event) => {
    if (event.target === elements.deleteDialog) elements.deleteDialog.close();
  });

  elements.deleteDialog.addEventListener('close', () => {
    pendingDeleteId = null;
  });

  elements.cancelEdit.addEventListener('click', resetEventForm);
  elements.eventForm.addEventListener('submit', handleEventSubmit);

  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
  colorScheme.addEventListener('change', (event) => {
    try {
      if (localStorage.getItem('izanagi-theme')) return;
    } catch {
      /* Sin persistencia de tema disponible. */
    }
    applyTheme(event.matches ? 'dark' : 'light');
  });
}

/* -------------------------------------------------------------------------- */
/* Inicio                                                                     */
/* -------------------------------------------------------------------------- */

async function loadData() {
  const payload = await api('/api/data');

  state.events =
    payload.events && typeof payload.events === 'object' && !Array.isArray(payload.events)
      ? payload.events
      : {};

  const hourlyRate = Number(payload.settings?.hourlyRate);
  const nightPlus = Number(payload.settings?.nightPlus);
  state.settings = {
    hourlyRate: Number.isFinite(hourlyRate) && hourlyRate >= 0 ? hourlyRate : 10,
    nightPlus: Number.isFinite(nightPlus) && nightPlus >= 0 ? nightPlus : 0.5,
  };

  state.salaries = Array.isArray(payload.salaries) ? payload.salaries : [];
}

async function init() {
  applyTheme(document.documentElement.dataset.theme || 'light');
  bindEvents();

  try {
    await loadData();
  } catch (error) {
    showToast(`No se pudieron cargar los datos: ${error.message}`);
  }

  syncSettingsInputs();
  renderCalendar();
  updateDashboard();
  renderSalaryTable();
  await syncSalaries();
}

init();
