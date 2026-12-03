(function () {
  // mobile menu
  var hdr = document.querySelector('.hdr');
  var btn = document.querySelector('.menu-btn');
  if (hdr && btn) {
    btn.addEventListener('click', function () {
      var open = hdr.classList.toggle('nav-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && hdr.classList.contains('nav-open')) { btn.click(); btn.focus(); }
    });
  }

  // pre-fill the quote form from ?service=slug or ?town=Name
  var params = new URLSearchParams(location.search);
  var svc = params.get('service');
  var town = params.get('town');
  if (svc) {
    var opt = document.querySelector('#q-service option[data-slug="' + svc.replace(/[^a-z0-9-]/g, '') + '"]');
    if (opt) opt.selected = true;
  }
  if (town) {
    var sel = document.getElementById('q-town');
    if (sel) for (var i = 0; i < sel.options.length; i++) if (sel.options[i].text === town) sel.selectedIndex = i;
  }

  // quote form
  document.querySelectorAll('form.qform').forEach(function (form) {
    var status = form.querySelector('.f-status');
    var submit = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      status.classList.remove('err');
      if (form.company_website && form.company_website.value) return; // bot
      if (form.dataset.live !== 'true') {
        // Placeholder endpoint: never send anything.
        status.textContent = 'Thanks! (Preview mode: this form is not connected yet, so nothing was sent.)';
        return;
      }
      submit.disabled = true;
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);   // 4xx/5xx: never say "thanks" when the lead did not arrive
          form.reset();
          status.textContent = 'Thanks! We got your request and will be in touch soon.';
        })
        .catch(function () {
          status.classList.add('err');
          status.textContent = 'Sorry, something went wrong. Please call us instead.';
        })
        .finally(function () { submit.disabled = false; });
    });
  });
})();
