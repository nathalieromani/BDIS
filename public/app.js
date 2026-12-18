// Participant client. Renders whatever the server sends; holds no study content of its own.
'use strict';
(function () {
  const main = document.getElementById('main');
  const footer = document.getElementById('footer');
  const banner = document.getElementById('banner');
  let shownAt = 0;
  let requestId = null;

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  };

  const money = (x) => (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', Number.isInteger(x) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

  async function api(path, body, retry = 1) {
    try {
      const res = await fetch('/api/p' + path, body === undefined ? { cache: 'no-store' } : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({ error: 'Unexpected response from the server.' }));
      if (!res.ok) {
        const e = new Error(data.error || 'Request failed.');
        e.status = res.status;
        e.data = data;
        throw e;
      }
      return data;
    } catch (e) {
      if (e.status === undefined && retry > 0) {
        await new Promise((r) => setTimeout(r, 800));
        return api(path, body, retry - 1);
      }
      if (e.status === undefined) e.message = 'The connection to the server failed. Please check your connection and try again.';
      throw e;
    }
  }

  function screen(title, ...kids) {
    main.replaceChildren(el('h1', { tabindex: '-1', id: 'title', text: title }), ...kids.filter((k) => k != null));
    document.title = title + ' – Stock-ordering simulation';
    document.getElementById('title').focus();
  }

  const errorBox = () => el('p', { class: 'error', role: 'alert', 'aria-live': 'assertive' });
  const paragraphs = (list) => list.map((t) => el('p', { text: t }));

  function busy(form, on) {
    form.querySelectorAll('button, input, textarea').forEach((b) => {
      if (b.type === 'submit' || b.tagName === 'BUTTON') b.disabled = on;
    });
  }

  async function act(form, errBox, fn) {
    busy(form, true);
    errBox.textContent = '';
    try {
      render(await fn());
    } catch (e) {
      errBox.textContent = e.message;
      if (e.status === 409 || e.status === 401) setTimeout(load, 1500);
      busy(form, false);
    }
  }

  function render(s) {
    banner.hidden = !s.test;
    banner.textContent = s.test ? 'TEST SESSION – stored as test data, not research data' : '';
    footer.textContent = s.resumeCode ? `Your resume code: ${s.resumeCode}. If you are interrupted, open this page again and enter the code.` : '';

    const views = {
      consent,
      closed,
      instructions,
      comprehension,
      round,
      scored_intro: scoredIntro,
      part_intro: partIntro,
      part_questionnaire: partQuestionnaire,
      questionnaire,
      debrief,
      finished,
      withdrawn,
      abandoned: closedSession
    };

    (views[s.step] || closedSession)(s);
  }

  function resumeForm() {
    const err = errorBox();
    const input = el('input', {
      type: 'text',
      id: 'resume',
      name: 'resume',
      autocomplete: 'off',
      'aria-describedby': 'resume-help'
    });

    const form = el('form', { class: 'card', novalidate: true },
      el('h2', { text: 'Continue an earlier session' }),
      el('label', { for: 'resume', text: 'Resume code' }),
      el('p', {
        id: 'resume-help',
        text: 'The code was shown at the bottom of the page during your session (for example ABCD-EFGH).'
      }),
      input,
      ' ',
      el('button', { type: 'submit', class: 'secondary', text: 'Continue' }),
      err
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(form, err, () => api('/resume', { code: input.value }));
    });

    return form;
  }

  function closed() {
    screen('Study not open',
      el('p', { text: 'This study is not open at the moment. Thank you for your interest.' }),
      resumeForm()
    );
  }

  function closedSession() {
    screen('Session closed',
      el('p', { text: 'This session is closed and cannot be continued. Thank you for your time.' })
    );
  }

  function consent(s) {
    const c = s.consent;
    const err = errorBox();
    const agree = el('input', { type: 'checkbox', id: 'agree' });
    const adult = el('input', { type: 'checkbox', id: 'adult' });

    const form = el('form', { novalidate: true },
      el('div', { class: 'card' }, paragraphs(c.paragraphs)),
      el('label', { class: 'check', for: 'agree' }, agree, el('span', { text: c.agreeLabel })),
      el('label', { class: 'check', for: 'adult' }, adult, el('span', { text: c.adultLabel })),
      err,
      el('button', { type: 'submit', text: 'Start' })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!agree.checked || !adult.checked) {
        err.textContent = 'To take part, please tick both boxes. If you do not wish to take part, you can close this window.';
        return;
      }
      act(form, err, () => api('/consent', { agree: true, adult: true }));
    });

    screen(c.title, form, resumeForm());
  }

  function instructions(s) {
    const err = errorBox();

    const form = el('form', {},
      el('div', { class: 'card' }, paragraphs(s.paragraphs)),
      err,
      el('button', { type: 'submit', text: 'Continue' })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(form, err, () => api('/continue', { from: 'instructions' }));
    });

    screen('Instructions',
      el('p', {
        class: 'notice',
        text: `Please note your resume code: ${s.resumeCode}. If the page closes, you can continue with it.`
      }),
      form
    );
  }

  function comprehension(s, feedback = null, previous = {}) {
    const err = errorBox();

    const sets = s.questions.map((q, qi) => {
      const fb = feedback && feedback.find((f) => f.id === q.id);

      return el('fieldset', {},
        el('legend', { text: `${qi + 1}. ${q.text}` }),
        q.options.map((o, i) =>
          el('label', { class: 'check' },
            el('input', {
              type: 'radio',
              name: q.id,
              value: String(i),
              checked: previous[q.id] === String(i) && fb && fb.correct
            }),
            el('span', { text: o })
          )
        ),
        fb && !fb.correct
          ? el('p', { class: 'error', text: 'Not quite. ' + fb.explanation })
          : null
      );
    });

    const form = el('form', { novalidate: true },
      el('p', {
        text: 'Please answer these questions to check the instructions are clear. You can try again until all answers are correct.'
      }),
      sets,
      err,
      el('button', { type: 'submit', text: 'Check answers' })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const answers = {};

      for (const q of s.questions) {
        const c = form.querySelector(`input[name="${q.id}"]:checked`);
        if (c) answers[q.id] = c.value;
      }

      if (Object.keys(answers).length < s.questions.length) {
        err.textContent = 'Please answer all questions.';
        return;
      }

      busy(form, true);

      api('/comprehension', { answers }).then((r) => {
        if (r.feedback) comprehension(r, r.feedback, answers);
        else render(r);
      }).catch((e) => {
        err.textContent = e.message;
        busy(form, false);
      });
    });

    screen(feedback ? 'Check your answers' : 'Quick check', form);
  }

  // Bar + optional line chart (SVG). bars/line are arrays of numbers or null, same length as labels.
  function chart({ title, labels, bars, barName, line, lineName }) {
    const W = 520, H = 190, padL = 34, padR = 10, top = 22;
    const vals = [...bars, ...(line || [])].filter((x) => x != null);
    const max = Math.max(10, ...vals) * 1.1;
    const n = labels.length;
    const slot = (W - padL - padR) / Math.max(n, 1);
    const y = (v) => top + (H - top) * (1 - v / max);
    const ns = 'http://www.w3.org/2000/svg';

    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 26}`);
    svg.setAttribute('aria-hidden', 'true');

    const add = (tag, a, text) => {
      const e = document.createElementNS(ns, tag);
      for (const k in a) e.setAttribute(k, a[k]);
      if (text != null) e.textContent = text;
      svg.append(e);
      return e;
    };

    for (const f of [0, 0.5, 1]) {
      const v = Math.round(max * f / 1.1);
      add('line', {
        x1: padL,
        x2: W - padR,
        y1: y(v),
        y2: y(v),
        stroke: '#e1e4e9'
      });
      add('text', {
        x: padL - 4,
        y: y(v) + 4,
        'text-anchor': 'end',
        'font-size': 11,
        fill: '#4a5361'
      }, v);
    }

    const dense = n > 14;
    const every = Math.ceil(n / 10);

    labels.forEach((lab, i) => {
      const cx = padL + slot * i + slot / 2;

      if (bars[i] != null) {
        add('rect', {
          x: cx - slot * 0.3,
          y: y(bars[i]),
          width: slot * 0.6,
          height: H - y(bars[i]),
          fill: '#7f93ad'
        });

        if (!dense) {
          add('text', {
            x: cx,
            y: y(bars[i]) - 4,
            'text-anchor': 'middle',
            'font-size': 11,
            fill: '#1d232b'
          }, bars[i]);
        }
      }

      if (!dense || (n - 1 - i) % every === 0) {
        add('text', {
          x: cx,
          y: H + 16,
          'text-anchor': 'middle',
          'font-size': 11,
          fill: '#4a5361'
        }, lab);
      }
    });

    if (line) {
      const pts = line
        .map((v, i) => (v == null ? null : [padL + slot * i + slot / 2, y(v)]))
        .filter(Boolean);

      if (pts.length > 1) {
        add('polyline', {
          points: pts.map((p) => p.join(',')).join(' '),
          fill: 'none',
          stroke: '#1f3b5c',
          'stroke-width': 2.5
        });
      }

      pts.forEach(([px, py]) => {
        add('circle', {
          cx: px,
          cy: py,
          r: n > 14 ? 2.5 : 4,
          fill: '#1f3b5c'
        });
      });
    }

    const legend = el('p', { class: 'legend' },
      el('span', { class: 'sw bar' }),
      ` ${barName}`,
      line ? [' ', el('span', { class: 'sw line' }), ` ${lineName}`] : null
    );

    const desc = labels.map((lab, i) =>
      `${lab}: ${barName} ${bars[i] ?? 'n/a'}${line ? `, ${lineName} ${line[i] ?? 'n/a'}` : ''}`
    ).join('; ');

    return el('figure', { class: 'card chart' },
      el('figcaption', { text: title }),
      svg,
      legend,
      el('p', { class: 'sr-only', text: desc })
    );
  }

  // Assign a semantic color to numeric values.
  function numberTone(value) {
    const n = Number(value);

    if (!Number.isFinite(n) || n === 0) return 'tone-neutral';
    return n < 0 ? 'tone-negative' : 'tone-positive';
  }

  function kpis(s) {
    const k = s.kpis;

    const card = (label, value, sub, tone = 'tone-neutral') =>
      el('li', { class: 'kpi' },
        el('span', { class: 'k', text: label }),
        el('span', { class: `v ${tone}`, text: value }),
        sub ? el('span', { class: 'sub', text: sub }) : null
      );

    const so = s.part
      ? 'this part so far'
      : s.phase === 'practice'
        ? 'practice so far'
        : 'so far';

    return el('ul', { class: 'kpis', 'aria-label': 'Key figures' },
      card('Current stock — FOODS_3_090', `${s.stock} units`, 'Walmart · Store CA_3'),
      card('Units sold', String(k.unitsSold), so),
      card('Revenue', money(k.revenue), so),
      card('Purchase cost', money(k.purchaseCost), so),
      card('Holding cost', money(k.holdingCost), so),
      card('Profit', money(k.profit), so, numberTone(k.profit))
    );
  }

  function prices(s) {
    const i = s.info;

    const item = (k, v) =>
      el('li', {},
        el('span', { class: 'k', text: k }),
        ' ',
        el('strong', { text: v })
      );

    return el('ul', { class: 'prices card', 'aria-label': 'Prices and costs' },
      item('Selling price', `${money(i.price)} per unit`),
      item('Purchase price', `${money(i.unitCost)} per unit`),
      item('Holding cost', `${money(i.holdingCost)} per unit left at the end of a period`),
      item('Demand per period', i.demandText),
      item('After the final period', `leftover units refunded at ${money(i.refund)}`)
    );
  }

  function trends(s) {
    // Played periods are always the last entries of the history, in order.
    const h = s.history;
    const p = s.periods;

    const short = (label) =>
      label.replace(/^Practice period /, 'P')
        .replace(/^Period /, 'P')
        .replace(/^Day /, 'D');

    const sold = h.map((_, i) => {
      const fromEnd = h.length - 1 - i;
      return fromEnd < p.length ? p[p.length - 1 - fromEnd].sold : null;
    });

    const demand = chart({
      title: 'Demand and sales (units)',
      labels: h.map((x) => short(x.label)),
      bars: h.map((x) => x.value),
      barName: 'Demand',
      line: sold,
      lineName: 'Units sold'
    });

    const recent = p.slice(-Math.min(14, Math.max(7, h.length)));

    const stock = chart({
      title: 'Stock level at the start of each period (units)',
      labels: [...recent.map((x) => `P${x.period}`), 'Now'],
      bars: [...recent.map((x) => x.openingStock), s.stock],
      barName: 'Opening stock'
    });

    return el('div', { class: 'trends' }, demand, stock);
  }

  function periodTable(s) {
    const cols = [
      ['Period', 'period'],
      ['Opening stock', 'openingStock'],
      ['Order', 'order'],
      ['Demand', 'demand'],
      ['Sold', 'sold'],
      ['Lost sales', 'lost'],
      ['Leftover', 'leftover'],
      ['Revenue', 'revenue', true],
      ['Purchase cost', 'purchaseCost', true],
      ['Profit', 'profit', true]
    ];

    const body = s.periods.length
      ? [...s.periods].reverse().map((p) =>
          el('tr', {},
            cols.map(([, k, m]) =>
              el('td', { text: m ? money(p[k]) : p[k] })
            )
          )
        )
      : [
          el('tr', {},
            el('td', {
              colspan: String(cols.length),
              text: 'No completed periods yet.'
            })
          )
        ];

    return el('section', { class: 'card', 'aria-labelledby': 'past-title' },
      el('h2', {
        id: 'past-title',
        text: s.phase === 'practice' ? 'Past practice periods' : 'Past periods'
      }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'periods' },
          el('thead', {},
            el('tr', {},
              cols.map(([h]) => el('th', { scope: 'col', text: h }))
            )
          ),
          el('tbody', {}, body)
        )
      )
    );
  }

  function heading(s) {
    if (s.part) return `Part ${s.part} of ${s.parts} · Period ${s.round} of ${s.rounds}`;

    return s.phase === 'practice'
      ? `Practice period ${s.round} of ${s.rounds} (not scored)`
      : `Period ${s.round} of ${s.rounds}`;
  }

  function round(s) {
    if (s.result) return result(s);

    const i = s.info;
    const err = errorBox();

    const input = el('input', {
      type: 'text',
      id: 'order',
      name: 'order',
      inputmode: 'numeric',
      autocomplete: 'off',
      'aria-describedby': 'order-help'
    });

    const form = el('form', { class: 'card order', novalidate: true },
      el('div', { class: 'order-row' },
        el('div', {},
          el('label', { for: 'order', text: 'Your order for this period (units)' }),
          el('span', {
            id: 'order-help',
            class: 'k',
            text: `Whole number from ${i.orderMin} to ${i.orderMax}`
          }),
          el('br'),
          input
        ),
        el('button', { type: 'submit', text: 'Submit order' })
      ),
      err
    );

    const advice = s.advice
      ? el('section', {
          class: 'advice advice--featured',
          'aria-labelledby': 'advice-title'
        },
          el('div', { class: 'advice-topline' }, '✦ SYSTEM RECOMMENDATION'),
          el('h2', { id: 'advice-title', text: s.advice.title }),
          el('div', { class: 'advice-copy' }, paragraphs(s.advice.lines))
        )
      : null;

    requestId = uuid();

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();

      const raw = input.value.trim();

      if (raw === '') {
        err.textContent = 'Please enter an order quantity.';
        input.focus();
        return;
      }

      const clientMs = Math.round(performance.now() - shownAt);

      act(form, err, () => api('/round', {
        phase: s.phase,
        round: s.round,
        part: s.part,
        order: raw,
        requestId,
        clientMs
      }));
    });

    screen(heading(s), kpis(s), prices(s), trends(s), advice, form, periodTable(s));
    shownAt = performance.now();
  }

  function result(s) {
    const r = s.result;
    const err = errorBox();

    const rows = [
      ['Stock at start', r.startStock],
      ['You ordered', r.ordered],
      ['Demand', r.demand],
      ['Units sold', r.sold],
      ['Left over (carried to next period)', r.leftover],
      ['Lost sales', r.lost],
      ['Profit this period', money(r.profit)]
    ];

    if (s.lastRound) {
      rows.push([
        `Refund for ${r.leftover} units left at the end of the ${s.part ? 'part' : 'final period'}`,
        money(r.refund)
      ]);
    }

    rows.push([
      s.part
        ? 'Profit in this part so far'
        : s.phase === 'practice'
          ? 'Practice profit so far'
          : 'Total profit so far',
      money(r.totalProfit)
    ]);

    const table = el('table', { class: 'result' },
      el('tbody', {},
        rows.map(([k, v]) =>
          el('tr', {},
            el('th', { scope: 'row', text: k }),
            el('td', { text: v })
          )
        )
      )
    );

    const form = el('form', {},
      err,
      el('button', {
        type: 'submit',
        text: s.lastRound ? 'Continue' : 'Next period'
      })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(form, err, () => api('/next', {
        phase: s.phase,
        round: s.round,
        part: s.part
      }));
    });

    screen(`${heading(s)}: result`, table, form);
  }

  function scoredIntro(s) {
    const err = errorBox();

    const form = el('form', {},
      err,
      el('button', { type: 'submit', text: 'Start the scored periods' })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(form, err, () => api('/continue', { from: 'scored_intro' }));
    });

    screen('Practice finished',
      el('p', {
        text: `The practice periods are over. Now the ${s.rounds} scored periods begin. Your stock starts again at ${s.stock} units and your profit at $0.`
      }),
      form
    );
  }

  function partIntro(s) {
    const err = errorBox();

    const form = el('form', {},
      err,
      el('button', { type: 'submit', text: `Start part ${s.part}` })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(form, err, () => api('/continue', { from: 'part_intro' }));
    });

    screen(`Part ${s.part} of ${s.parts}`,
      el('p', {
        text: `Part ${s.part - 1} is finished. Part ${s.part} continues with the next days of sales. Your stock is reset to ${s.stock} units and your profit for the part starts at $0. Leftover units are refunded at the end of the part.`
      }),
      form
    );
  }

  function partQuestionnaire(s) {
    questionnaire(s, {
      path: '/part-questionnaire',
      title: `Questions about part ${s.part} of ${s.parts}`,
      comment: false
    });
  }

  function questionnaire(s, {
    path = '/questionnaire',
    title = 'Questionnaire',
    comment: withComment = true
  } = {}) {
    const err = errorBox();

    const sets = s.items.map((it) =>
      el('fieldset', { id: 'item-' + it.id },
        el('legend', { text: it.text }),
        it.anchors ? el('p', { class: 'k', text: it.anchors }) : null,
        el('div', { class: 'scale' },
          Array.from({ length: it.max - it.min + 1 }, (_, k) => it.min + k)
            .map((v) =>
              el('label', {},
                el('input', {
                  type: 'radio',
                  name: it.id,
                  value: String(v)
                }),
                String(v)
              )
            )
        )
      )
    );

    const comment = withComment
      ? el('textarea', { id: 'comment', name: 'comment', maxlength: '2000' })
      : null;

    const form = el('form', { novalidate: true },
      sets,
      withComment ? el('label', { for: 'comment', text: s.commentLabel }) : null,
      comment,
      err,
      el('p'),
      el('button', { type: 'submit', text: 'Submit answers' })
    );

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();

      const answers = withComment ? { comment: comment.value } : {};

      for (const it of s.items) {
        const c = form.querySelector(`input[name="${it.id}"]:checked`);
        if (c) answers[it.id] = c.value;
      }

      const missing = s.items.filter((it) => it.required && !answers[it.id]);

      if (missing.length) {
        err.textContent = 'Please answer every statement before continuing.';
        return;
      }

      act(form, err, () => api(path, { answers }));
    });

    screen(title,
      s.items.length
        ? el('p', { text: 'Please say how much you agree with each statement.' })
        : null,
      form
    );
  }

  function debrief(s) {
    const err = errorBox();
    const confirmBox = el('input', {
      type: 'checkbox',
      id: 'confirm-withdraw'
    });

    const wform = el('form', { class: 'card', novalidate: true },
      el('h2', { text: 'Withdraw your data' }),
      el('p', { text: s.withdrawText }),
      el('label', { class: 'check', for: 'confirm-withdraw' },
        confirmBox,
        el('span', { text: 'Yes, delete my decisions and answers.' })
      ),
      err,
      el('button', {
        type: 'submit',
        class: 'secondary',
        text: 'Withdraw my data'
      })
    );

    wform.addEventListener('submit', (ev) => {
      ev.preventDefault();

      if (!confirmBox.checked) {
        err.textContent = 'Please tick the box to confirm.';
        return;
      }

      act(wform, err, () => api('/withdraw', { confirm: true }));
    });

    const ferr = errorBox();

    const fform = el('form', {},
      ferr,
      el('button', { type: 'submit', text: 'Finish' })
    );

    fform.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(fform, ferr, () => api('/finish', {}));
    });

    screen('Thank you',
      el('p', { text: `Your total profit: ${money(s.totalProfit)}.` }),
      el('div', { class: 'card' }, paragraphs(s.paragraphs)),
      wform,
      fform
    );
  }

  function finished(s) {
    screen('Study complete',
      el('p', { text: 'Your participation is complete. You may close this window.' }),
      el('p', {
        text: `Your participant code (only needed if you contact the researcher): ${s.participantId}`
      })
    );
  }

  function withdrawn() {
    screen('Data withdrawn',
      el('p', {
        text: 'Your decisions and answers have been deleted. Thank you for your time. You may close the window.'
      })
    );
  }

  async function load() {
    try {
      render(await api('/state'));
    } catch (e) {
      screen('Connection problem',
        el('p', { class: 'error', text: e.message }),
        el('button', {
          type: 'button',
          text: 'Try again',
          onclick: load
        })
      );
    }
  }

  load();
})();