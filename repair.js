(function () {
  var form = document.getElementById("repairForm");
  var status = document.getElementById("repairStatus");
  var results = document.getElementById("repairResults");
  if (!form || !status || !results) return;

  function paramsFromForm() {
    var data = new FormData(form);
    var p = new URLSearchParams();
    ["q", "brand", "model", "category", "route", "safety", "commercial_ok"].forEach(function (key) {
      var v = String(data.get(key) || "").trim();
      if (v) p.set(key, v);
    });
    p.set("limit", "100");
    return p;
  }

  function fillFromUrl() {
    var p = new URLSearchParams(location.search);
    ["q", "brand", "model", "category", "route", "safety", "commercial_ok"].forEach(function (key) {
      var el = form.elements[key];
      if (el && p.get(key)) el.value = p.get(key);
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function categoryLabel(value) {
    return ({
      household_dishwasher: "Household dishwasher",
      household_washing_machine: "Household washing machine",
      refrigerating_appliance: "Refrigerating appliance",
      vacuum_cleaner: "Vacuum cleaner",
      mobile_phone_or_tablet: "Mobile phone or tablet",
      household_tumble_dryer: "Household tumble dryer",
      electronic_display: "Electronic display"
    })[value] || value || "";
  }

  function safetyLabel(value) {
    if (value === "printable") return "Printable";
    if (value === "caution") return "Caution";
    if (value === "not_printable") return "Not printable";
    return value || "";
  }

  function card(part) {
    var article = el("article", "repair-card");
    article.id = part.id;
    var heading = el("h2");
    var headingLink = el("a", "", part.name);
    headingLink.href = "/repair/" + part.id;
    heading.appendChild(headingLink);
    article.appendChild(heading);
    var product = part.product || {};
    article.appendChild(el("p", "repair-meta", [product.brand, product.model, categoryLabel(product.category)].filter(Boolean).join(" · ")));
    if (part.part_numbers && part.part_numbers.length) {
      article.appendChild(el("p", "repair-meta", "Part numbers: " + part.part_numbers.join(", ")));
    }
    var fileHint = part.printable_files && part.printable_files[0] && part.printable_files[0].file_material_hint;
    if (part.material_hint || fileHint) {
      var mats = [];
      if (part.material_hint) mats.push("EmitRun: " + part.material_hint);
      if (fileHint) mats.push("Designer: " + fileHint);
      article.appendChild(el("p", "repair-meta", mats.join(" · ")));
    }
    var tags = el("p", "repair-tags");
    tags.appendChild(el("span", "repair-tag", part.route_label || part.route));
    tags.appendChild(el("span", "repair-tag", "Safety: " + safetyLabel(part.safety_class)));
    if (part.printable_files && part.printable_files[0]) {
      tags.appendChild(el("span", "repair-tag", part.printable_files[0].commercial_ok ? "Commercial use OK" : "Personal use only"));
    }
    article.appendChild(tags);
    var answers = el("div", "repair-answers");
    [["Can you buy it?", part.answers.can_you_buy_it], ["Can you print it?", part.answers.can_you_print_it], ["Proven by makers?", part.answers.proven_by_makers], ["Is it safe?", part.answers.is_it_safe]].forEach(function (row) {
      var box = el("div");
      box.appendChild(el("strong", "", row[0]));
      box.appendChild(el("span", "", row[1]));
      answers.appendChild(box);
    });
    article.appendChild(answers);
    if (part.printable_files && part.printable_files[0]) {
      var file = part.printable_files[0];
      var link = el("p");
      var a = el("a", "", file.title || file.url);
      a.href = file.url;
      a.rel = "nofollow noopener noreferrer";
      a.target = "_blank";
      link.appendChild(document.createTextNode("Indexed file: "));
      link.appendChild(a);
      link.appendChild(document.createTextNode(" · " + file.licence + (file.commercial_ok ? "" : " · designer permission needed")));
      article.appendChild(link);
    }
    if (part.sources && part.sources[0]) {
      var src = el("p", "repair-meta");
      var s = el("a", "", part.sources[0].title);
      s.href = part.sources[0].url;
      s.rel = "nofollow noopener noreferrer";
      s.target = "_blank";
      src.appendChild(document.createTextNode("Source: "));
      src.appendChild(s);
      article.appendChild(src);
    }
    if (part.cta) {
      var cta = el("a", "btn-primary", part.cta.label);
      cta.href = part.cta.href;
      if (/^https:\/\/(?!emitrun\.com)/.test(part.cta.href)) {
        cta.target = "_blank";
        cta.rel = "nofollow noopener noreferrer";
      }
      article.appendChild(cta);
    }
    return article;
  }

  function render(data) {
    results.textContent = "";
    var matches = data.matches || [];
    status.textContent = matches.length ? (data.total + " matching part" + (data.total === 1 ? "" : "s")) : "No indexed part matches that search.";
    matches.forEach(function (part) { results.appendChild(card(part)); });
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target) target.scrollIntoView();
    }
  }

  function search() {
    var p = paramsFromForm();
    status.textContent = "Searching…";
    fetch("/api/repair/search?" + p.toString()).then(function (r) { return r.json(); }).then(render).catch(function () {
      fetch("/data/repair-index.json").then(function (r) { return r.json(); }).then(function (index) {
        var q = (form.elements.q.value || "").toLowerCase();
        var matches = (index.parts || []).filter(function (part) {
          return !q || (part.name + " " + part.id).toLowerCase().indexOf(q) >= 0;
        }).map(function (part) {
          return {
            id: part.id,
            name: part.name,
            product: (index.products || []).filter(function (p) { return p.id === part.product_id; })[0],
            route: part.route,
            route_label: part.route,
            safety_class: part.safety_class,
            answers: {
              can_you_buy_it: "See the part record.",
              can_you_print_it: part.printable_files && part.printable_files.length ? "A file is indexed." : "No file indexed.",
              proven_by_makers: "No maker fit confirmations yet.",
              is_it_safe: safetyLabel(part.safety_class) + ": " + part.safety_reason
            },
            printable_files: part.printable_files,
            sources: part.sources,
            cta: null
          };
        });
        render({ total: matches.length, matches: matches });
      }).catch(function () {
        status.textContent = "The Repair Index could not be loaded.";
      });
    });
  }

  fillFromUrl();
  function applySearch() {
    var p = paramsFromForm();
    p.delete("limit");
    history.replaceState(null, "", "/repair" + (p.toString() ? "?" + p.toString() : ""));
    search();
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    applySearch();
  });
  ["category", "route", "safety", "commercial_ok"].forEach(function (key) {
    if (form.elements[key]) form.elements[key].addEventListener("change", applySearch);
  });
  search();
})();
