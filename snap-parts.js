/* Parts breakdown after a homepage snap: numbered outlines, routes, inferred material, and a printable parts kit. */
(function () {
  var kitState = { parts: [], selected: {}, data: null };
  var MATERIALS = ["PLA", "PETG", "ABS", "ASA", "TPU", "PA/Nylon", "PA-CF", "standard resin", "tough resin"];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function kitPayload() {
    if (!kitState.data || !kitState.parts.length) return null;
    var ids = Object.keys(kitState.selected).filter(function (id) { return kitState.selected[id]; }).map(Number);
    if (!ids.length) return null;
    var lines = [];
    var low = 0, high = 0;
    kitState.parts.forEach(function (p) {
      if (ids.indexOf(p.id) < 0 || !p.printable) return;
      var estimate = p.estimate || null;
      if (estimate) { low += estimate.low || 0; high += estimate.high || 0; }
      lines.push({
        id: p.id,
        label: p.label,
        route: p.route,
        file_ref: p.file && p.file.url ? p.file.url : null,
        material: p.material || "PETG",
        estimate: estimate,
        license: p.file && p.file.license ? p.file.license : null,
        needs_designer_permission: !!(p.file && p.file.needs_designer_permission),
        material_recommendation: p.material_recommendation || null,
        risk: p.risk || null,
        maker_requirements: p.maker_requirements || null
      });
    });
    if (!lines.length) return null;
    return {
      parts: lines,
      split_allowed: true,
      maker_requirements: {
        enclosure: lines.some(function (line) { return line.maker_requirements && line.maker_requirements.enclosure; }),
        hardened_nozzle: lines.some(function (line) { return line.maker_requirements && line.maker_requirements.hardened_nozzle; })
      },
      kit_total: { low: low, high: high, text: low === high ? "$" + low + " minimum job price" : "about $" + low + "–" + high, label: "Early access pilot / Estimate, not a quote" }
    };
  }

  function renderKit(box) {
    box.innerHTML = "";
    var kit = kitPayload();
    box.appendChild(el("p", "sp-kicker", "Parts kit"));
    if (!kit) {
      box.appendChild(el("p", "photo-match-note", "Select printable parts to build a kit."));
      return;
    }
    kit.parts.forEach(function (line) {
      var row = el("p", "sp-kit-line");
      row.appendChild(el("strong", null, line.label));
      row.appendChild(document.createTextNode(" · " + (line.material || "") + " · " + (line.estimate ? line.estimate.text : "Estimate, not a quote")));
      box.appendChild(row);
    });
    box.appendChild(el("p", "sp-kit-total", "Kit total: " + kit.kit_total.text));
    box.appendChild(el("p", "photo-match-note", "Early access pilot / Estimate, not a quote"));
    box.appendChild(el("p", "photo-match-note", "Guidance, not a guarantee"));
    box.appendChild(el("p", "sp-swarm", "May be printed by several makers near you"));
    if (kit.parts.some(function (line) { return line.needs_designer_permission; })) {
      box.appendChild(el("p", "photo-match-note", "One or more kit files are non-commercial. Designer permission is needed before a maker can print those for a fee."));
    }
  }

  function routeClass(route) {
    return "sp-route sp-route-" + String(route || "").replace(/_/g, "-");
  }

  function riskClass(level) {
    return "sp-risk sp-risk-" + String(level || "amber");
  }

  function refreshKit(wrap) {
    var kitBox = wrap.querySelector(".sp-kit");
    if (kitBox) renderKit(kitBox);
  }

  function applyChoice(wrap, part, material) {
    var product = (kitState.data && (kitState.data.product || (kitState.data.identify && kitState.data.identify.product))) || {};
    fetch("/api/material-guide", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        label: part.label,
        spec: part.spec || "",
        material_hint: part.material_hint || "",
        route: part.route,
        route_reason: part.route_reason || "",
        printable: part.printable,
        product: product,
        material: material,
        slug: part.file && part.file.slug
      })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      part.material = d.material;
      part.estimate = d.estimate || part.estimate;
      part.maker_requirements = d.maker_requirements || part.maker_requirements;
      var item = wrap.querySelector('[data-part-id="' + part.id + '"]');
      if (item) {
        var mat = item.querySelector(".sp-material");
        if (mat) mat.textContent = "Material: " + part.material;
        var est = item.querySelector(".sp-estimate");
        if (est && part.estimate) est.textContent = part.estimate.text + " · Estimate, not a quote";
        var reason = item.querySelector(".sp-reason");
        if (reason && d.material_recommendation && d.material_recommendation.reason && d.material === part.material) {
          reason.textContent = "Changed to " + part.material + ". Guidance, not a guarantee.";
        }
      }
      refreshKit(wrap);
    }).catch(function () {});
  }

  function mount(container, data, photoUrl) {
    if (!container || !data || !Array.isArray(data.parts) || !data.parts.length) return;
    kitState = { parts: data.parts, selected: {}, data: data };
    data.parts.forEach(function (p) {
      if (p.printable && (p.broken || p.missing)) kitState.selected[p.id] = true;
    });

    var wrap = el("section", "sp-wrap");
    wrap.setAttribute("aria-label", "Parts in this photo");
    wrap.appendChild(el("p", "sp-kicker", "Early access pilot"));
    wrap.appendChild(el("h2", "sp-title", "Parts in this photo"));
    var productName = data.product ? [data.product.brand, data.product.model, data.product.name].filter(Boolean).join(" ") : "";
    var product = data.identify && data.identify.summary ? data.identify.summary : (productName ? productName : "");
    if (/^we think this is this object\.?$/i.test(product)) product = productName || "";
    if (product) wrap.appendChild(el("p", "sp-guess", product));
    if (data.identify && typeof data.identify.confidence === "number") {
      wrap.appendChild(el("p", "photo-match-note", "Confidence: " + Math.round(data.identify.confidence * 100) + "%"));
    }

    var stage = el("div", "sp-stage");
    if (photoUrl) {
      var frame = el("div", "sp-photo");
      var img = el("img");
      img.src = photoUrl;
      img.alt = "Your photo with numbered parts";
      frame.appendChild(img);
      data.parts.forEach(function (p) {
        if (!p.box || p.hidden) return;
        var mark = el("button", "sp-box");
        mark.type = "button";
        mark.style.left = (p.box.x * 100) + "%";
        mark.style.top = (p.box.y * 100) + "%";
        mark.style.width = (p.box.w * 100) + "%";
        mark.style.height = (p.box.h * 100) + "%";
        mark.setAttribute("aria-label", "Part " + p.id + ": " + p.label);
        mark.appendChild(el("span", "sp-num", String(p.id)));
        mark.addEventListener("click", function () {
          window.dispatchEvent(new CustomEvent("emitrun-snap-part", { detail: { id: p.id } }));
          var row = wrap.querySelector('[data-part-id="' + p.id + '"]');
          if (row) row.scrollIntoView({ block: "nearest" });
          if (p.printable) {
            kitState.selected[p.id] = !kitState.selected[p.id];
            refreshKit(wrap);
            var check = wrap.querySelector('[data-kit-id="' + p.id + '"]');
            if (check) check.checked = !!kitState.selected[p.id];
          }
        });
        frame.appendChild(mark);
      });
      stage.appendChild(frame);
    }
    wrap.appendChild(stage);

    wrap.appendChild(el("p", "photo-match-note", data.scale_note || (data.identify && data.identify.scale_note) || "For a rough size, put a coin or ruler in the photo."));
    var kitBox = el("div", "sp-kit");
    renderKit(kitBox);
    wrap.appendChild(kitBox);

    var list = el("ol", "sp-list");
    data.parts.forEach(function (p) {
      var li = el("li", "sp-item");
      li.dataset.partId = String(p.id);
      var head = el("div", "sp-item-head");
      head.appendChild(el("span", "sp-num", String(p.id)));
      head.appendChild(el("strong", null, p.label));
      if (p.broken) head.appendChild(el("span", "sp-flag", "Looks broken"));
      if (p.missing) head.appendChild(el("span", "sp-flag", "Looks missing"));
      li.appendChild(head);
      if (p.hidden) li.appendChild(el("p", "photo-match-note", p.note || "Hidden internal part — cannot be seen in this photo"));
      if (p.approx_size) {
        li.appendChild(el("p", "photo-match-note", "About " + p.approx_size.width_mm + " × " + p.approx_size.height_mm + " mm, approximate, from photo. Not exact."));
      }
      var tag = el("p", routeClass(p.route), p.route_label || p.route);
      li.appendChild(tag);
      if (p.risk && p.risk.level) {
        li.appendChild(el("p", riskClass(p.risk.level), (p.risk.label || p.risk.level) + (p.risk.reasons && p.risk.reasons[0] ? ": " + p.risk.reasons[0] : "")));
      }
      if (p.route_reason) li.appendChild(el("p", "photo-match-note", p.route_reason));
      if (p.material && p.printable) {
        li.appendChild(el("p", "sp-material", "Material: " + p.material));
        if (p.material_recommendation && p.material_recommendation.reason) {
          li.appendChild(el("p", "photo-match-note sp-reason", p.material_recommendation.reason));
        }
        if (p.material_recommendation && p.material_recommendation.inference_source) {
          li.appendChild(el("p", "photo-match-note", p.material_recommendation.inference_source));
        }
        li.appendChild(el("p", "photo-match-note", "Guidance, not a guarantee"));
      }
      if (p.change_prompt && p.printable) {
        var change = el("p", "sp-change");
        change.appendChild(document.createTextNode(p.change_prompt + " "));
        var sel = el("select");
        sel.setAttribute("aria-label", "Optional material change");
        MATERIALS.forEach(function (name) {
          var opt = el("option", null, name);
          opt.value = name;
          if (name === p.material) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener("change", function () {
          p.material = sel.value;
          var mat = li.querySelector(".sp-material");
          if (mat) mat.textContent = "Material: " + p.material;
          var reason = li.querySelector(".sp-reason");
          if (reason) reason.textContent = "Changed to " + p.material + ". Guidance, not a guarantee.";
          refreshKit(wrap);
          applyChoice(wrap, p, sel.value);
        });
        change.appendChild(sel);
        li.appendChild(change);
      }
      if (p.spec && p.route === "buy_off_the_shelf") li.appendChild(el("p", "sp-spec", "Spec: " + p.spec));
      if (p.file && p.file.license) {
        li.appendChild(el("p", "sp-license", "Licence: " + p.file.license + (p.file.needs_designer_permission ? " (personal use only — designer permission needed)" : "")));
      }
      if (p.route_link) {
        var linkText = p.route === "needs_designer" ? "Start a design request" : p.route === "buy_off_the_shelf" ? "Search for this spec" : p.route === "not_printable" ? "Why we can't print this" : "Open file";
        var a = el("a", "sp-next", linkText);
        a.href = p.route_link;
        a.target = p.route_link.indexOf("https://emitrun.com") === 0 || p.route_link.charAt(0) === "/" ? "_self" : "_blank";
        a.rel = "noopener";
        li.appendChild(a);
      }
      if (p.printable) {
        var lab = el("label", "sp-kit-check");
        var cb = el("input");
        cb.type = "checkbox";
        cb.dataset.kitId = String(p.id);
        cb.checked = !!kitState.selected[p.id];
        cb.addEventListener("change", function () {
          kitState.selected[p.id] = cb.checked;
          refreshKit(wrap);
        });
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(" Add to parts kit"));
        li.appendChild(lab);
        if (p.estimate) li.appendChild(el("p", "photo-match-note sp-estimate", p.estimate.text + " · Estimate, not a quote"));
      }
      list.appendChild(li);
    });
    wrap.appendChild(list);
    wrap.appendChild(el("p", "photo-match-note", "AI checks your photo. It's only saved if you send a request, then deleted after 30 days. Location data is removed."));

    container.appendChild(wrap);
  }

  window.EmitRunSnapParts = { mount: mount, kitPayload: kitPayload };
})();
