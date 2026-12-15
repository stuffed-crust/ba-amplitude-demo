/* Demo booking flow instrumented for Amplitude Analytics, Session Replay and Experiment.
   Event and property names match project 934629 "[AK] - British Airways". */
(function () {
  'use strict';
  var CFG = window.DEMO_CONFIG || {};
  var $app = document.getElementById('app');

  // ---------------------------------------------------------------- Amplitude
  var amp = window.amplitude;
  var keyOk = CFG.AMPLITUDE_API_KEY && CFG.AMPLITUDE_API_KEY.indexOf('REPLACE') !== 0;
  var deployOk = CFG.EXPERIMENT_DEPLOYMENT_KEY && CFG.EXPERIMENT_DEPLOYMENT_KEY.indexOf('REPLACE') !== 0;
  var experiment = null;
  var experimentReady = Promise.resolve();

  if (amp && keyOk) {
    if (window.sessionReplay) {
      amp.add(window.sessionReplay.plugin({ sampleRate: CFG.SESSION_REPLAY_SAMPLE_RATE || 1 }));
    }
    if (window.engagement) {
      amp.add(window.engagement.plugin());
    }
    amp.init(CFG.AMPLITUDE_API_KEY, {
      autocapture: {
        attribution: true, pageViews: true, sessions: true, formInteractions: true,
        fileDownloads: true, elementInteractions: true, frustrationInteractions: true, webVitals: true,
      },
    });
  } else {
    console.warn('[demo] Amplitude API key not set in config.js: events are logged to the console only.');
  }

  if (window.Experiment && deployOk && keyOk) {
    experiment = window.Experiment.Experiment.initializeWithAmplitudeAnalytics(CFG.EXPERIMENT_DEPLOYMENT_KEY);
    experimentReady = experiment.start().catch(function (e) { console.warn('[demo] experiment start failed', e); });
  }

  function track(name, props) {
    props = Object.assign({ platform: 'ba.com' }, props || {});
    if (amp && keyOk) amp.track(name, props);
    console.log('[track]', name, props);
  }
  // Booking-level analysis: every event in a journey carries the booking_reference group.
  function setBooking(refCode, props) {
    if (!(amp && keyOk) || !refCode) return;
    amp.setGroup('booking_reference', refCode);
    if (props) {
      var gi = new amp.Identify();
      Object.keys(props).forEach(function (k) { if (props[k] !== undefined) gi.set(k, props[k]); });
      amp.groupIdentify('booking_reference', refCode, gi);
    }
  }
  function identify(props) {
    if (!(amp && keyOk)) return;
    var id = new amp.Identify();
    Object.keys(props).forEach(function (k) { id.set(k, props[k]); });
    amp.identify(id);
  }

  // ---------------------------------------------------------------- Data
  var AIRPORTS = [
    { code: 'LHR', name: 'London Heathrow' }, { code: 'LGW', name: 'London Gatwick' },
    { code: 'MAN', name: 'Manchester' }, { code: 'EDI', name: 'Edinburgh' },
    { code: 'JFK', name: 'New York JFK', region: 'North America', haul: 'Long haul', base: 389 },
    { code: 'MCO', name: 'Orlando', region: 'North America', haul: 'Long haul', base: 449 },
    { code: 'BGI', name: 'Barbados', region: 'Caribbean', haul: 'Long haul', base: 529 },
    { code: 'DXB', name: 'Dubai', region: 'Middle East', haul: 'Long haul', base: 359 },
    { code: 'MLE', name: 'Malé, Maldives', region: 'Asia & Indian Ocean', haul: 'Long haul', base: 689 },
    { code: 'BCN', name: 'Barcelona', region: 'Europe', haul: 'Short haul', base: 69 },
    { code: 'FAO', name: 'Faro', region: 'Europe', haul: 'Short haul', base: 79 },
    { code: 'AGP', name: 'Málaga', region: 'Europe', haul: 'Short haul', base: 74 },
    { code: 'FCO', name: 'Rome', region: 'Europe', haul: 'Short haul', base: 82 },
    { code: 'CDG', name: 'Paris', region: 'Europe', haul: 'Short haul', base: 59 },
  ];
  var PHOTOS = { BGI: 'img/bgi.jpg', JFK: 'img/jfk.jpg', DXB: 'img/dxb.jpg', MLE: 'img/mle.jpg', BCN: 'img/bcn.jpg', FCO: 'img/fco.jpg', CDG: 'img/cdg.jpg', FAO: 'img/fao.jpg' };
  var DEST_CARDS = ['BGI', 'JFK', 'DXB', 'MLE', 'BCN', 'FAO', 'FCO', 'CDG'].map(function (c) { return { code: c }; });
  function cardImg(code) { return PHOTOS[code] ? '<div class="img" style="background-image:url(' + PHOTOS[code] + ')"></div>' : '<div class="img img-fallback"></div>'; }
  var CABINS = [
    { key: 'Economy', label: 'Euro Traveller / World Traveller', mult: 1 },
    { key: 'Premium Economy', label: 'World Traveller Plus', mult: 1.9 },
    { key: 'Business', label: 'Club', mult: 4.2 },
    { key: 'First', label: 'First', mult: 7.5 },
  ];
  function airport(code) { return AIRPORTS.filter(function (a) { return a.code === code; })[0]; }
  function gbp(n) { return '£' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function ref() { var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
  function isoDate(d) { return d.toISOString().slice(0, 10); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function fmtDate(s) { return new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---------------------------------------------------------------- State
  var S = JSON.parse(sessionStorage.getItem('ba-demo-state') || 'null') || {
    search: null, flight: null, seats: [], seatProduct: null, seatRevenue: 0, extras: 0, avios: 0,
    bookingReference: null, user: null, seatMapOpenedAt: null, deepest: 0,
  };
  function save() { sessionStorage.setItem('ba-demo-state', JSON.stringify(S)); }
  function reach(step) { if (step > S.deepest) { S.deepest = step; save(); } }

  var user = JSON.parse(localStorage.getItem('ba-demo-user') || 'null');
  function renderAccount() {
    var btn = document.getElementById('login-btn');
    var av = document.getElementById('avios-balance');
    if (user) { btn.textContent = user.firstName + ' · Log out'; av.textContent = user.avios.toLocaleString('en-GB') + ' Avios'; av.classList.remove('hidden'); }
    else { btn.textContent = 'Log in'; av.classList.add('hidden'); }
  }
  if (user && amp && keyOk) amp.setUserId(user.id);

  // ---------------------------------------------------------------- UI helpers
  function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.add('hidden'); }, 2600); }
  function modal(html, onMount) {
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal-bg"><div class="modal">' + html + '</div></div>';
    var bg = root.firstChild;
    bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
    function close() { root.innerHTML = ''; }
    if (onMount) onMount(bg.querySelector('.modal'), close);
    return close;
  }
  function stepsBar(current) {
    var names = ['Search', 'Select flights', 'Seats & extras', 'Payment', 'Confirmation'];
    return '<div class="steps">' + names.map(function (n, i) {
      var cls = i + 1 < current ? 'done' : i + 1 === current ? 'current' : '';
      return '<span class="' + cls + '">' + (i + 1) + '. ' + n + '</span>';
    }).join('') + '</div>';
  }
  function summary() {
    if (!S.flight) return '';
    var f = S.flight, sr = S.search, pax = sr.passengers;
    var fares = f.fare_gbp * pax, taxes = f.taxes_fees_gbp * pax;
    var total = fares + taxes + S.seatRevenue + S.extras + (S.upgradeRevenue || 0) - S.avios;
    return '<aside class="summary"><h3>Your trip</h3>' +
      '<div class="row"><span>' + esc(sr.origin) + ' → ' + esc(sr.destination) + '</span><span>' + esc(f.flight_number) + '</span></div>' +
      '<div class="row"><span>' + fmtDate(sr.depart) + '</span><span>' + esc(f.cabin) + '</span></div>' +
      '<div class="row"><span>' + pax + ' passenger' + (pax > 1 ? 's' : '') + (sr.children ? ' (' + sr.children + ' child' + (sr.children > 1 ? 'ren' : '') + ')' : '') + '</span><span>' + gbp(fares) + '</span></div>' +
      '<div class="row"><span>Taxes, fees &amp; charges</span><span>' + gbp(taxes) + '</span></div>' +
      (S.seatRevenue ? '<div class="row"><span>Seats</span><span>' + gbp(S.seatRevenue) + '</span></div>' : '') +
      (S.upgradeRevenue ? '<div class="row"><span>Cabin upgrade</span><span>' + gbp(S.upgradeRevenue) + '</span></div>' : '') +
      (S.extras ? '<div class="row"><span>Extras</span><span>' + gbp(S.extras) + '</span></div>' : '') +
      (S.avios ? '<div class="row"><span>Avios part-pay</span><span>−' + gbp(S.avios) + '</span></div>' : '') +
      '<div class="row total"><span>Total</span><span>' + gbp(total) + '</span></div></aside>';
  }
  function totalPaid() {
    var f = S.flight, pax = S.search.passengers;
    return Math.round(((f.fare_gbp + f.taxes_fees_gbp) * pax + S.seatRevenue + S.extras + (S.upgradeRevenue || 0) - S.avios) * 100) / 100;
  }
  function contactCentre(reason, avoidable) {
    modal('<h2>Call us</h2><p>Our contact centre is open 24 hours. For this demo the call is simulated.</p>' +
      '<p class="muted">Reason: ' + esc(reason) + '</p><div class="actions"><button class="btn" data-close>Request a call back</button></div>',
      function (m, close) {
        m.querySelector('[data-close]').onclick = function () {
          track('Contact Centre Call Requested', { platform: 'Contact Centre', call_reason: reason, avoidable: !!avoidable, estimated_cost_gbp: 6.5, booking_reference: S.bookingReference || undefined, children: S.search ? S.search.children : 0 });
          if (S.bookingReference) setBooking(S.bookingReference, { called_contact_centre: true });
          close(); toast('Thanks, we will call you back shortly.');
        };
      });
  }

  // ---------------------------------------------------------------- Pages
  function pageHome() {
    var today = new Date();
    var d1 = isoDate(addDays(today, 30)), d2 = isoDate(addDays(today, 37));
    var opts = function (sel, list) { return list.map(function (a) { return '<option value="' + a.code + '"' + (a.code === sel ? ' selected' : '') + '>' + a.name + ' (' + a.code + ')</option>'; }).join(''); };
    $app.innerHTML =
      '<section class="hero"><div class="wrap">' +
      '<h1>Book flights and holidays</h1><p>Family holidays, city breaks and long-haul escapes, with Avios on every trip.</p>' +
      '<div class="search-card"><div class="tabs"><button class="active">Flights</button><button data-soon>Flight + Hotel</button><button data-soon>Car hire</button></div>' +
      '<form id="search" class="grid grid-search">' +
      '<div><label for="from">From</label><select id="from">' + opts('LHR', AIRPORTS.filter(function (a) { return !a.base; })) + '</select></div>' +
      '<div><label for="to">To</label><select id="to">' + opts('MCO', AIRPORTS.filter(function (a) { return a.base; })) + '</select></div>' +
      '<div><label for="depart">Depart</label><input id="depart" type="date" value="' + d1 + '"></div>' +
      '<div><label for="ret">Return</label><input id="ret" type="date" value="' + d2 + '"></div>' +
      '<div><label for="adults">Adults</label><select id="adults">' + [1, 2, 3, 4].map(function (n) { return '<option' + (n === 2 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="kids">Children (2–11)</label><select id="kids">' + [0, 1, 2, 3].map(function (n) { return '<option' + (n === 2 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
      '<div><button class="btn btn-red" type="submit">Find flights</button></div>' +
      '</form></div></div></section>' +
      '<section class="block"><div class="wrap"><h2>Inspiration for your next trip</h2><p class="lede">Return fares per person in World Traveller and Euro Traveller, including taxes, fees and carrier charges.</p><div class="cards">' +
      DEST_CARDS.map(function (c) {
        var a = airport(c.code);
        return '<div class="card" data-dest="' + c.code + '">' + cardImg(c.code) + '<div class="body"><h3>' + a.name + '</h3><div class="from">' + a.region + ' · Return from</div><div class="price">' + gbp(a.base) + '</div></div></div>';
      }).join('') + '</div></div></section>' +
      '<section class="block" style="padding-top:0"><div class="wrap promo">' +
      '<div class="promo-tile" style="background-image:linear-gradient(90deg,rgba(1,33,79,.92) 0%,rgba(1,33,79,.55) 60%,rgba(1,33,79,.1)),url(img/cabin.jpg)"><h3>Travelling with children?</h3><p>Children under 12 are always seated with an adult on their booking.</p><button class="btn btn-ghost btn-sm" data-help>Find out more</button></div>' +
      '<div class="promo-tile" style="background-image:linear-gradient(90deg,rgba(1,33,79,.92) 0%,rgba(1,33,79,.55) 60%,rgba(1,33,79,.1)),url(img/lounge.jpg)"><h3>Part-pay with Avios</h3><p>Use your Avios to reduce the price of any flight.</p><button class="btn btn-ghost btn-sm" id="fare-alert">Set a fare alert</button></div>' +
      '</div></section>';

    var form = document.getElementById('search');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var adults = +document.getElementById('adults').value, kids = +document.getElementById('kids').value;
      var to = document.getElementById('to').value;
      S = Object.assign(S, { search: { origin: document.getElementById('from').value, destination: to, depart: document.getElementById('depart').value, ret: document.getElementById('ret').value, adults: adults, children: kids, passengers: adults + kids }, flight: null, seats: [], seatProduct: null, seatRevenue: 0, extras: 0, avios: 0, upgradeRevenue: 0, bookingReference: null, deepest: 0 });
      reach(1); save();
      identify({ traveller_type: kids > 0 ? 'Families & Groups' : 'Solo & Couples', adults_only_booking: kids === 0 });
      track('Flight Search Submitted', { origin: S.search.origin, destination: to, destination_searched: airport(to).name, destination_region: airport(to).region, haul: airport(to).haul, passengers: S.search.passengers, children: kids, adults_only_booking: kids === 0, is_returning_visitor: !!localStorage.getItem('ba-demo-returning') });
      localStorage.setItem('ba-demo-returning', '1');
      location.hash = '#/flights';
    });
    $app.querySelectorAll('[data-dest]').forEach(function (el) {
      el.onclick = function () {
        var a = airport(el.dataset.dest);
        track('Destination Browsed', { destination: a.name, destination_iata: a.code, destination_region: a.region });
        document.getElementById('to').value = a.code; window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    $app.querySelectorAll('[data-soon]').forEach(function (b) { b.onclick = function () { toast('Not available in this demo'); }; });
    $app.querySelector('[data-help]').onclick = function () { location.hash = '#/help'; };
    document.getElementById('fare-alert').onclick = function () {
      var to = document.getElementById('to').value;
      track('Fare Alert Set', { origin: document.getElementById('from').value, destination: to, route: document.getElementById('from').value + '-' + to });
      toast('Fare alert set. We will email you when prices drop.');
    };
  }

  function buildFlights(sr, dateStr) {
    var dest = airport(sr.destination), seed = dateStr.split('-').reduce(function (a, b) { return a + +b; }, 0);
    var times = dest.haul === 'Long haul' ? [['09:25', '13:50'], ['11:40', '16:05'], ['14:15', '18:45'], ['17:30', '21:55']] : [['06:45', '10:05'], ['10:20', '13:40'], ['15:10', '18:30'], ['19:55', '23:15']];
    return times.map(function (t, i) {
      var var_ = ((seed * (i + 3)) % 7) * 11;
      return {
        flight_number: 'BA' + ((dest.haul === 'Long haul' ? 2000 : 400) + ((seed + i * 37) % 99)),
        dep: t[0], arr: t[1],
        duration: dest.haul === 'Long haul' ? (8 + (i % 2)) + 'h ' + (10 + i * 5) + 'm' : '2h ' + (20 + i * 5) + 'm',
        fares: CABINS.map(function (c, ci) {
          var na = (dest.haul === 'Short haul' && ci >= 2 && ci !== 2) || (ci === 3 && i % 2 === 1);
          var left = (seed + i + ci) % 5 === 0 ? (2 + ci) : null;
          return { cabin: c.key, label: c.label, amount: na ? null : Math.round((dest.base / 2 + var_) * c.mult), left: left };
        }),
      };
    });
  }

  function pageFlights() {
    if (!S.search) { location.hash = '#/'; return; }
    var sr = S.search, dest = airport(sr.destination);
    var base = new Date(sr.depart + 'T12:00:00');
    var days = [-3, -2, -1, 0, 1, 2, 3].map(function (n) { return isoDate(addDays(base, n)); });
    var flights = buildFlights(sr, sr.depart);
    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>' + esc(airport(sr.origin).name) + ' to ' + esc(dest.name) + '</h1><div class="sub">' + fmtDate(sr.depart) + ' · ' + sr.passengers + ' passengers</div>' + stepsBar(2) + '</div></div>' +
      '<div class="wrap"><div class="datebar">' + days.map(function (d) {
        var lo = Math.round(dest.base / 2 + (d.split('-').reduce(function (a, b) { return a + +b; }, 0) % 7) * 11);
        return '<button data-date="' + d + '" class="' + (d === sr.depart ? 'active' : '') + '">' + fmtDate(d) + '<b>from ' + gbp(lo) + '</b></button>';
      }).join('') + '</div>' +
      '<div class="toolbar"><div>' + flights.length + ' flights found · prices per person</div><div><label for="sort" style="display:inline;margin-right:6px">Sort by</label><select id="sort"><option>Recommended</option><option>Price</option><option>Departure time</option><option>Duration</option></select></div></div>' +
      flights.map(function (f, i) {
        return '<div class="flight"><div class="info"><div class="times">' + f.dep + ' → ' + f.arr + '</div><div class="meta">' + f.flight_number + ' · Direct · ' + f.duration + ' · Operated by British Airways (demo)</div><div class="links"><a data-rules="' + i + '">Fare rules</a><a data-alert="' + i + '">Set fare alert</a></div></div>' +
          f.fares.map(function (fa, ci) {
            if (!fa.amount) return '<div class="fare na"><div class="cab">' + fa.label + '</div><div class="amt">–</div><div class="cab">Not available</div></div>';
            return '<div class="fare" data-f="' + i + '" data-c="' + ci + '"><div class="cab">' + fa.label + '</div><div class="amt">' + gbp(fa.amount) + '</div>' + (fa.left ? '<div class="left">' + fa.left + ' seats left</div>' : '<div class="cab">&nbsp;</div>') + '</div>';
          }).join('') + '</div>';
      }).join('') + '<p class="muted" style="color:var(--grey);font-size:13px">Need help? <a href="#" id="call">Call us</a></p></div>';

    $app.querySelectorAll('[data-date]').forEach(function (b) {
      b.onclick = function () { track('Search Dates Changed', { origin: sr.origin, destination: sr.destination, route: sr.origin + '-' + sr.destination }); S.search.depart = b.dataset.date; save(); pageFlights(); };
    });
    document.getElementById('sort').onchange = function (e) { track('Flight Search Submitted', { origin: sr.origin, destination: sr.destination, passengers: sr.passengers, children: sr.children, sort_applied: e.target.value, filter_used: true, flights_returned: flights.length }); };
    $app.querySelectorAll('[data-rules]').forEach(function (a) {
      a.onclick = function () {
        var f = flights[+a.dataset.rules];
        modal('<h2>Fare rules · ' + f.flight_number + '</h2><p><b>Changes:</b> permitted for a fee plus any fare difference.</p><p><b>Cancellations:</b> taxes refundable.</p><p><b>Seats:</b> seat selection is chargeable on Basic and Standard fares. Children under 12 are seated next to an adult on the same booking free of charge at check-in.</p><div class="actions"><button class="btn" data-x>Close</button></div>', function (m, close) { m.querySelector('[data-x]').onclick = close; });
        track('Fare Rules Viewed', { flight_number: f.flight_number, route: sr.origin + '-' + sr.destination, sections_read: 3 });
      };
    });
    $app.querySelectorAll('[data-alert]').forEach(function (a) { a.onclick = function () { track('Fare Alert Set', { origin: sr.origin, destination: sr.destination, route: sr.origin + '-' + sr.destination, flight_number: flights[+a.dataset.alert].flight_number }); toast('Fare alert set'); }; });
    document.getElementById('call').onclick = function (e) { e.preventDefault(); contactCentre('Booking help', false); };
    $app.querySelectorAll('.fare[data-f]').forEach(function (el) {
      el.onclick = function () {
        var f = flights[+el.dataset.f], fa = f.fares[+el.dataset.c];
        S.bookingReference = ref();
        S.flight = { flight_number: f.flight_number, cabin: fa.cabin, fare_gbp: fa.amount, taxes_fees_gbp: Math.round(fa.amount * (dest.haul === 'Long haul' ? 0.42 : 0.3)), dep: f.dep, arr: f.arr, haul: dest.haul, route: sr.origin + '-' + sr.destination };
        S.seats = []; S.seatProduct = null; S.seatRevenue = 0; S.extras = 0; S.avios = 0; S.upgradeRevenue = 0; reach(2); save();
        setBooking(S.bookingReference, { traveller_type: sr.children > 0 ? 'Families & Groups' : 'Solo & Couples', passengers: sr.passengers, children: sr.children, route: S.flight.route, destination: dest.name, cabin: fa.cabin, haul: dest.haul, booking_status: 'Started', seat_product: 'None', upgrade: 'None', hit_seat_map_friction: false, called_contact_centre: false });
        track('Flight Selected', { booking_reference: S.bookingReference, cabin: fa.cabin, fare_gbp: fa.amount, price_per_person_gbp: fa.amount, route: S.flight.route, haul: dest.haul, flight_number: f.flight_number, origin: sr.origin, destination: sr.destination, passengers: sr.passengers, children: sr.children, seats_left: fa.left ? String(fa.left) : 'Plenty', flights_shown: flights.length });
        location.hash = '#/seats';
      };
    });
  }

  function pageSeats() {
    if (!S.flight) { location.hash = '#/'; return; }
    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>Seats &amp; extras</h1><div class="sub">' + esc(S.flight.flight_number) + ' · ' + esc(S.flight.cabin) + '</div>' + stepsBar(3) + '</div></div><div class="wrap" style="padding:40px 20px">Loading seat map…</div>';
    experimentReady.then(function () { renderSeats(); });
  }

  function renderSeats() {
    var sr = S.search, f = S.flight, pax = sr.passengers;
    var fee = f.haul === 'Long haul' ? 32 : 14;
    var variant = 'control';
    if (experiment) { var v = experiment.variant(CFG.FLAG_KEY); if (v && v.value) variant = v.value; }
    var forced = new URLSearchParams(location.search).get('variant'); // demo override: ?variant=treatment
    if (forced === 'treatment' || forced === 'control') variant = forced;
    identify({ experiment_variant: variant });
    var treatment = variant === 'treatment' && sr.children > 0;
    var showTreatmentPanel = variant === 'treatment';
    var cols = ['A', 'B', 'C', null, 'D', 'E', 'F', null, 'G', 'H', 'J'];
    var rows = [];
    for (var r = 20; r <= 36; r++) rows.push(r);
    // Families rarely find seats together: block most adjacent pairs.
    var taken = {};
    rows.forEach(function (r) { cols.forEach(function (c, i) { if (c && ((r * 7 + i * 3) % 5 !== 0)) taken[r + c] = true; }); });
    var together = false;
    var firstOpen = S.seatMapTrackedRef !== S.bookingReference;
    S.seatMapTrackedRef = S.bookingReference; reach(3); save();
    if (firstOpen) track('Seat Map Opened', { booking_reference: S.bookingReference, seat_fee_per_person_gbp: fee, seats_together_available: together, children: sr.children, passengers: pax, cabin: f.cabin, route: f.route, haul: f.haul, free_seat_selection: f.cabin === 'Business' || f.cabin === 'First' });

    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>Seats &amp; extras</h1><div class="sub">' + esc(f.flight_number) + ' · ' + esc(f.cabin) + ' · ' + pax + ' passengers</div>' + stepsBar(3) + '</div></div>' +
      '<div class="wrap layout-2"><div>' +
      (showTreatmentPanel ? '<div class="reassure" id="reassure"><div class="icon" aria-hidden="true">👨‍👩‍👧</div><div><h3>Your children will sit with an adult</h3><div>Children under 12 are always seated next to an adult on your booking, at no extra cost. You don’t need to pay for seats to sit together.</div></div></div>' : '') +
      (treatment ? '<div class="bundle"><div><span class="tag">NEW</span><h3>Family sit-together bundle</h3><div class="muted">Guaranteed seats together for all ' + pax + ' of you · ' + gbp(15) + ' per person</div></div><div><div style="font-size:22px;font-weight:700;color:var(--navy-dark);margin-bottom:6px">' + gbp(15 * pax) + '</div><button class="btn" id="bundle">Add bundle</button></div></div>' : '') +
      '<div class="panel"><h2>Choose your seats</h2><div class="muted">Select ' + pax + ' seats · ' + gbp(fee) + ' per seat · Extra legroom seats ' + gbp(fee + 20) + '</div>' +
      (sr.children && !showTreatmentPanel ? '<div class="warning">Limited seats together are available on this flight. Select seats to guarantee your party sits together.</div>' : '') +
      '<div class="legend"><span><i></i>Available</span><span><i style="background:var(--navy);border-color:var(--navy)"></i>Selected</span><span><i style="background:#c9ced6;border-color:#c9ced6"></i>Unavailable</span><span><i style="border-color:var(--gold)"></i>Extra legroom</span></div>' +
      '<div class="seatmap">' + rows.map(function (r) {
        return '<div class="seatrow"><span class="num">' + r + '</span>' + cols.map(function (c) {
          if (!c) return '<span class="aisle"></span>';
          var id = r + c, cls = 'seat' + (taken[id] ? ' taken' : '') + (r === 20 ? ' xl' : '') + (S.seats.indexOf(id) >= 0 ? ' sel' : '');
          return '<button class="' + cls + '" data-seat="' + id + '" aria-label="Seat ' + id + '">' + c + '</button>';
        }).join('') + '<span class="num">' + r + '</span></div>';
      }).join('') + '</div>' +
      '<div class="seat-actions"><button class="btn" id="confirm-seats">Confirm seats</button><button class="btn btn-ghost" id="skip">Continue without seats</button><button class="btn btn-ghost" id="call">Call us about seating</button></div></div>' +
      '<div class="upgrade" id="upgrade"><div><h3>Upgrade to ' + (f.cabin === 'Economy' ? 'World Traveller Plus' : 'Club') + '</h3><div style="color:#c8d6ea">More space, more comfort. From ' + gbp(f.haul === 'Long haul' ? 289 : 79) + ' per person.</div></div><button class="btn btn-ghost" id="upgrade-btn">Upgrade</button></div>' +
      '<div class="panel"><h2>Extras</h2><label class="check"><input type="checkbox" id="bag"> Add an extra checked bag (' + gbp(65) + ')</label><label class="check"><input type="checkbox" id="lounge"> Lounge access (' + gbp(45) + ' per person)</label></div>' +
      '<div style="text-align:right"><button class="btn btn-red" id="to-pay">Continue to payment</button></div>' +
      '</div>' + summary() + '</div>';

    var offer = f.cabin === 'Economy' ? 'World Traveller Plus upgrade' : 'Club upgrade';
    if (firstOpen) track('Cabin Upgrade Offer Viewed', { offer_type: offer, booking_reference: S.bookingReference, upgrade_discount_pct: 15 });

    $app.querySelectorAll('.seat:not(.taken)').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.seat, i = S.seats.indexOf(id);
        if (i >= 0) S.seats.splice(i, 1); else if (S.seats.length < pax) S.seats.push(id); else toast('You have already selected ' + pax + ' seats');
        b.classList.toggle('sel', S.seats.indexOf(id) >= 0); save();
      };
    });
    var bundleBtn = document.getElementById('bundle');
    if (bundleBtn) bundleBtn.onclick = function () {
      S.seatProduct = 'Family sit-together bundle'; S.seatRevenue = 15 * pax; save();
      track('Seats Purchased', { booking_reference: S.bookingReference, seat_product: S.seatProduct, seat_revenue_gbp: S.seatRevenue, seat_fee_gbp: 15, passengers: pax, children: sr.children, '[Experiment] Flag Key': CFG.FLAG_KEY, '[Experiment] Variant': variant });
      setBooking(S.bookingReference, { seat_product: S.seatProduct });
      toast('Family sit-together bundle added'); renderSeats();
    };
    document.getElementById('confirm-seats').onclick = function () {
      if (S.seats.length < pax) { toast('Please select ' + pax + ' seats, or continue without seats'); return; }
      var cost = S.seats.reduce(function (s, id) { return s + (id.indexOf('20') === 0 ? fee + 20 : fee); }, 0);
      S.seatProduct = 'Individual seats'; S.seatRevenue = cost; save();
      track('Seats Purchased', { booking_reference: S.bookingReference, seat_product: S.seatProduct, seat_revenue_gbp: cost, seat_fee_gbp: fee, passengers: pax, children: sr.children });
      setBooking(S.bookingReference, { seat_product: S.seatProduct });
      toast('Seats confirmed'); renderSeats();
    };
    function abandonSeatMap() {
      if (S.seatRevenue || S.seatAbandonedRef === S.bookingReference) return;
      S.seatAbandonedRef = S.bookingReference; save();
      setBooking(S.bookingReference, { hit_seat_map_friction: true });
      track('Seat Map Abandoned', { booking_reference: S.bookingReference, seats_together_cost_gbp: fee * pax, seat_fee_per_person_gbp: fee, children: sr.children, passengers: pax, seats_together_available: together, '[Experiment] Variant': variant });
    }
    document.getElementById('skip').onclick = function () { abandonSeatMap(); toast('No seats selected: seats will be allocated at check-in'); };
    document.getElementById('call').onclick = function () { contactCentre('Seating together', true); };
    document.getElementById('upgrade-btn').onclick = function () {
      var upTo = f.cabin === 'Economy' ? (f.haul === 'Long haul' ? 'World Traveller Plus' : 'Club Europe') : 'Club';
      var pp = f.haul === 'Long haul' ? 289 : 79;
      track('Cabin Upgrade Clicked', { upgrade_to: upTo, offer_type: offer, booking_reference: S.bookingReference });
      if (S.upgradeRevenue) { toast('Upgrade already added'); return; }
      modal('<h2>Upgrade to ' + esc(upTo) + '</h2><p>More space and comfort for all ' + pax + ' passengers.</p><p><b>' + gbp(pp) + ' per person · ' + gbp(pp * pax) + ' total</b></p><p class="muted">Demo only: no payment is taken.</p><div class="actions"><button class="btn btn-ghost" data-x>No thanks</button><button class="btn" data-ok>Add upgrade</button></div>', function (m, close) {
        m.querySelector('[data-x]').onclick = close;
        m.querySelector('[data-ok]').onclick = function () {
          S.upgradeRevenue = pp * pax; save();
          track('Cabin Upgrade Purchased', { booking_reference: S.bookingReference, upgrade_from: f.cabin, upgrade_to: upTo, upgrade_price_per_person_gbp: pp, upgrade_revenue_gbp: S.upgradeRevenue, passengers: pax, children: sr.children, route: f.route, haul: f.haul });
          setBooking(S.bookingReference, { upgrade: upTo });
          close(); toast('Upgrade added'); renderSeats();
        };
      });
    };
    ['bag', 'lounge'].forEach(function (id) {
      document.getElementById(id).onchange = function () {
        S.extras = (document.getElementById('bag').checked ? 65 : 0) + (document.getElementById('lounge').checked ? 45 * pax : 0); save();
        var sm = $app.querySelector('.summary'); if (sm) sm.outerHTML = summary();
      };
    });
    document.getElementById('to-pay').onclick = function () {
      if (!S.seatRevenue) abandonSeatMap();
      location.hash = '#/payment';
    };
  }

  function pagePayment() {
    if (!S.flight) { location.hash = '#/'; return; }
    reach(4); save();
    var f = S.flight, sr = S.search;
    setBooking(S.bookingReference, { booking_status: 'Reached payment' });
    track('Payment Started', { booking_reference: S.bookingReference, booking_value_gbp: totalPaid(), cabin: f.cabin, route: f.route, haul: f.haul, passengers: sr.passengers, children: sr.children, seat_product: S.seatProduct || 'None', seat_revenue_gbp: S.seatRevenue, is_first_booking: !localStorage.getItem('ba-demo-booked') });
    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>Passengers &amp; payment</h1>' + stepsBar(4) + '</div></div>' +
      '<div class="wrap layout-2"><div>' +
      '<div class="panel"><h2>Lead passenger</h2><div class="grid pay-grid"><div><label for="fn">First name</label><input id="fn" value="' + esc(user ? user.firstName : 'Alex') + '"></div><div><label for="ln">Last name</label><input id="ln" value="' + esc(user ? user.lastName : 'Taylor') + '"></div><div><label for="em">Email</label><input id="em" type="email" value="' + esc(user ? user.email : 'alex.taylor@example.com') + '"></div><div><label for="ph">Phone</label><input id="ph" value="07700 900123"></div></div></div>' +
      '<div class="panel"><h2>Part-pay with Avios</h2><div class="muted">' + (user ? 'You have ' + user.avios.toLocaleString('en-GB') + ' Avios.' : 'Log in to use your Avios.') + '</div><div style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="avios">' + (S.avios ? 'Avios applied' : 'Use 10,000 Avios to save ' + gbp(50)) + '</button></div></div>' +
      '<div class="panel"><h2>Payment</h2><div class="demo-card">Demo payment only. No card details are collected; a simulated test card is used.</div><label class="check"><input type="checkbox" id="tc" checked> I accept the fare rules and conditions of carriage</label></div>' +
      '<div style="display:flex;justify-content:space-between"><button class="btn btn-ghost" id="back">Back to seats</button><button class="btn btn-red" id="pay">Pay ' + gbp(totalPaid()) + '</button></div>' +
      '</div>' + summary() + '</div>';
    document.getElementById('avios').onclick = function () {
      if (!user) { track('Avios Part-Pay Applied', { avios_attempted: true, avios_applied: false, avios_value_gbp: 0, booking_reference: S.bookingReference }); openLogin(); return; }
      if (S.avios) return;
      S.avios = 50; save();
      track('Avios Part-Pay Applied', { avios_attempted: true, avios_applied: true, avios_value_gbp: 50, booking_reference: S.bookingReference });
      pagePayment();
    };
    document.getElementById('back').onclick = function () { location.hash = '#/seats'; };
    document.getElementById('pay').onclick = function () {
      if (!document.getElementById('tc').checked) { toast('Please accept the conditions to continue'); return; }
      var btn = this; btn.disabled = true; btn.textContent = 'Processing…';
      setTimeout(function () {
        var total = totalPaid(), anc = S.seatRevenue + S.extras + (S.upgradeRevenue || 0);
        setBooking(S.bookingReference, { booking_status: 'Booked', total_paid_gbp: total, seat_product: S.seatProduct || 'None' });
        reach(5);
        track('Booking Confirmed', { booking_reference: S.bookingReference, total_paid_gbp: total, booking_value_gbp: total, seat_revenue_gbp: S.seatRevenue, ancillary_revenue_gbp: anc, seat_product: S.seatProduct || 'None', cabin: S.flight.cabin, route: S.flight.route, haul: S.flight.haul, passengers: S.search.passengers, children: S.search.children, avios_applied: !!S.avios, is_first_booking: !localStorage.getItem('ba-demo-booked') });
        if (amp && keyOk) {
          var rev = new amp.Revenue().setProductId(S.flight.route + ' ' + S.flight.cabin).setPrice(total).setQuantity(1).setRevenueType('booking');
          amp.revenue(rev);
        }
        identify({ last_booking_route: S.flight.route, has_children: S.search.children > 0 });
        localStorage.setItem('ba-demo-booked', '1');
        S.confirmed = true; save();
        location.hash = '#/confirmation';
      }, 900);
    };
  }

  function pageConfirmation() {
    if (!S.confirmed) { location.hash = '#/'; return; }
    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>Booking confirmed</h1>' + stepsBar(5) + '</div></div>' +
      '<div class="wrap confirm"><div>Your booking reference</div><div class="ref">' + esc(S.bookingReference) + '</div>' +
      '<p>' + esc(S.flight.route) + ' · ' + fmtDate(S.search.depart) + ' · ' + esc(S.flight.flight_number) + ' · Total paid ' + gbp(totalPaid()) + '</p>' +
      '<div class="panel" style="max-width:520px;margin:30px auto;text-align:left"><h2>How easy was it to book today?</h2><div class="stars">' + [1, 2, 3, 4, 5].map(function (n) { return '<button data-star="' + n + '">★</button>'; }).join('') + '</div>' +
      '<label for="theme">What was this about?</label><select id="theme"><option>Ease of booking</option><option>Seating together</option><option>Seat fees</option><option>Seating reassurance</option><option>Seat bundle</option><option>Upgrade offer</option></select>' +
      '<label for="verb" style="margin-top:10px">Anything else?</label><input id="verb" placeholder="Tell us more (optional)"><div style="margin-top:12px;text-align:right"><button class="btn" id="survey">Submit feedback</button></div></div>' +
      '<button class="btn btn-ghost" id="again">Book another trip</button></div>';
    var score = 0;
    $app.querySelectorAll('[data-star]').forEach(function (b) { b.onclick = function () { score = +b.dataset.star; $app.querySelectorAll('[data-star]').forEach(function (x) { x.classList.toggle('on', +x.dataset.star <= score); }); }; });
    document.getElementById('survey').onclick = function () {
      if (!score) { toast('Please choose a rating'); return; }
      track('Feedback Survey Submitted', { survey_type: 'Post-booking', csat_score: score, theme: document.getElementById('theme').value, verbatim: document.getElementById('verb').value, booking_reference: S.bookingReference });
      this.closest('.panel').innerHTML = '<h2>Thank you for your feedback</h2>';
    };
    document.getElementById('again').onclick = function () { endSession(); S = { search: null, flight: null, seats: [], seatProduct: null, seatRevenue: 0, extras: 0, avios: 0, bookingReference: null, deepest: 0 }; save(); location.hash = '#/'; };
  }

  function pageSimple(title, body) {
    $app.innerHTML = '<div class="page-head"><div class="wrap"><h1>' + title + '</h1></div></div><div class="wrap" style="padding:30px 20px">' + body + '</div>';
  }
  function pageHelp() {
    pageSimple('Help and contacts', '<div class="panel"><h2>Travelling with children</h2><p>Children under 12 are always seated next to at least one adult on the same booking. If you haven’t chosen seats, we will seat you together at check-in at no extra cost.</p></div><div class="panel"><h2>Contact us</h2><p>Can’t find what you need?</p><button class="btn" id="call">Request a call back</button></div>');
    document.getElementById('call').onclick = function () { contactCentre('General enquiry', false); };
  }
  function pageDestinations() {
    pageSimple('Destinations', '<div class="cards">' + AIRPORTS.filter(function (a) { return a.base; }).map(function (a) { return '<div class="card" data-dest="' + a.code + '">' + cardImg(a.code) + '<div class="body"><h3>' + a.name + '</h3><div class="from">' + a.region + ' · from</div><div class="price">' + gbp(a.base) + '</div></div></div>'; }).join('') + '</div>');
    $app.querySelectorAll('[data-dest]').forEach(function (el) { el.onclick = function () { var a = airport(el.dataset.dest); track('Destination Browsed', { destination: a.name, destination_iata: a.code, destination_region: a.region }); location.hash = '#/'; }; });
  }
  function pageManage() {
    pageSimple('Manage my booking', '<div class="panel" style="max-width:480px"><label for="mref">Booking reference</label><input id="mref" placeholder="e.g. ' + (S.bookingReference || 'X7K2PQ') + '"><label for="mln" style="margin-top:10px">Last name</label><input id="mln"><div style="margin-top:14px"><button class="btn" id="find">Find booking</button></div></div>');
    document.getElementById('find').onclick = function () { contactCentre('Manage booking', false); };
  }

  // ---------------------------------------------------------------- Login (demo)
  function openLogin() {
    if (user) { user = null; localStorage.removeItem('ba-demo-user'); if (amp && keyOk) amp.reset(); renderAccount(); toast('Logged out'); return; }
    var names = [['Alex', 'Taylor'], ['Sam', 'Patel'], ['Jordan', 'Hughes'], ['Priya', 'Shah'], ['Chris', 'Okafor'], ['Morgan', 'Evans']];
    var pick = names[Math.floor(Math.random() * names.length)];
    var num = Math.floor(10000000 + Math.random() * 89999999);
    modal('<h2>Log in to the Executive Club (demo)</h2><p class="muted" style="color:var(--grey);font-size:14px">Demo accounts only. Do not enter real credentials.</p>' +
      '<label for="mem">Membership number</label><input id="mem" value="' + num + '"><label for="lfn" style="margin-top:10px">First name</label><input id="lfn" value="' + pick[0] + '"><label for="lln" style="margin-top:10px">Last name</label><input id="lln" value="' + pick[1] + '">' +
      '<label for="tier" style="margin-top:10px">Tier</label><select id="tier"><option>Blue</option><option>Bronze</option><option>Silver</option><option>Gold</option></select>' +
      '<div class="actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn" data-ok>Log in</button></div>', function (m, close) {
        m.querySelector('[data-x]').onclick = close;
        m.querySelector('[data-ok]').onclick = function () {
          var fn = m.querySelector('#lfn').value || 'Alex', ln = m.querySelector('#lln').value || 'Taylor';
          user = { id: 'EC' + m.querySelector('#mem').value, firstName: fn, lastName: ln, email: (fn + '.' + ln).toLowerCase() + '@example.com', tier: m.querySelector('#tier').value, avios: 8000 + Math.floor(Math.random() * 60000) };
          localStorage.setItem('ba-demo-user', JSON.stringify(user));
          if (amp && keyOk) amp.setUserId(user.id);
          identify({ executive_club_tier: user.tier, avios_balance: user.avios, first_name: fn });
          renderAccount(); close(); toast('Welcome back, ' + fn);
          if (location.hash === '#/payment') pagePayment();
        };
      });
  }
  document.getElementById('login-btn').onclick = openLogin;

  // ---------------------------------------------------------------- Session end + abandonment
  var ended = false;
  function endSession() {
    if (ended) return; ended = true;
    var started = +(sessionStorage.getItem('ba-demo-start') || Date.now());
    if (S.deepest >= 2 && S.deepest < 5 && !S.confirmed) track('Booking Abandoned', { booking_reference: S.bookingReference, abandoned_at: S.deepest === 3 ? 'Seat map' : 'Extras' });
    track('session_ended', { deepest_funnel_step_reached: S.deepest, converted: !!S.confirmed, session_duration_seconds: Math.round((Date.now() - started) / 1000) });
    if (amp && keyOk) amp.flush();
  }
  if (!sessionStorage.getItem('ba-demo-start')) sessionStorage.setItem('ba-demo-start', String(Date.now()));
  window.addEventListener('pagehide', endSession);

  // ---------------------------------------------------------------- Router
  var routes = { '': pageHome, flights: pageFlights, seats: pageSeats, payment: pagePayment, confirmation: pageConfirmation, help: pageHelp, destinations: pageDestinations, manage: pageManage };
  function route() {
    var key = (location.hash.replace(/^#\/?/, '') || '').split('?')[0];
    (routes[key] || pageHome)();
    document.querySelectorAll('.mainnav a').forEach(function (a) { a.classList.toggle('active', (a.dataset.nav === 'home' ? '' : a.dataset.nav) === key); });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  renderAccount();
  route();
})();
