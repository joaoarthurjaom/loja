// Funções compartilhadas entre o catálogo e o painel.
(function () {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const C = {};

  C.dinheiro = (v) => brl.format(Number(v) || 0);
  C.num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    let s = String(v).trim().replace(/[R$\s]/g, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s);
    return isFinite(n) ? n : null;
  };
  C.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  C.id = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  C.digitos = (s) => String(s || "").replace(/\D/g, "");
  C.whatsNumero = (s) => {
    let d = C.digitos(s);
    if (!d) return "";
    if (d.length <= 11) d = "55" + d;
    return d;
  };
  C.normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  // Preço que vale para o produto (ou variação escolhida)
  C.precoBase = (p, v) => (v && C.num(v.preco) !== null ? C.num(v.preco) : C.num(p.preco) || 0);
  C.precoFinal = (p, v) => {
    if (v && C.num(v.preco) !== null) return C.num(v.preco);
    const promo = C.num(p.precoPromo);
    const base = C.num(p.preco) || 0;
    return promo !== null && promo > 0 && promo < base ? promo : base;
  };
  C.emPromo = (p, v) => C.precoFinal(p, v) < C.precoBase(p, v) - 0.001;
  C.variacoesAtivas = (p) => (p.variacoes || []).filter((v) => v.ativa !== false);
  C.estoqueDe = (p, v) => {
    if (v) return C.num(v.estoque);
    const vs = C.variacoesAtivas(p);
    if (vs.length) {
      if (vs.some((x) => C.num(x.estoque) === null)) return null;
      return vs.reduce((s, x) => s + (C.num(x.estoque) || 0), 0);
    }
    return C.num(p.estoque);
  };
  C.esgotado = (p, v) => {
    const e = C.estoqueDe(p, v);
    return e !== null && e <= 0;
  };
  C.faixaPreco = (p) => {
    const vs = C.variacoesAtivas(p);
    if (!vs.length) return [C.precoFinal(p), C.precoFinal(p)];
    const ps = vs.map((v) => C.precoFinal(p, v));
    return [Math.min(...ps), Math.max(...ps)];
  };

  // Totais do pedido
  C.calcularPedido = (dados, itens, opcoes = {}) => {
    const cfg = dados.config || {};
    const subtotal = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
    let desconto = 0, cupom = null, erroCupom = "";
    if (opcoes.cupom) {
      const cod = String(opcoes.cupom).trim().toUpperCase();
      cupom = (dados.cupons || []).find((c) => c.ativo !== false && String(c.codigo).toUpperCase() === cod) || null;
      if (!cupom) erroCupom = "Cupom inválido";
      else if (C.num(cupom.minimo) && subtotal < C.num(cupom.minimo)) {
        erroCupom = "Cupom válido para pedidos a partir de " + C.dinheiro(cupom.minimo);
        cupom = null;
      } else {
        desconto = cupom.tipo === "%" ? subtotal * (C.num(cupom.valor) || 0) / 100 : (C.num(cupom.valor) || 0);
        desconto = Math.min(desconto, subtotal);
      }
    }
    let entrega = 0;
    const aCombinar = opcoes.tipoEntrega === "entrega" && !!cfg.entregaACombinar;
    if (opcoes.tipoEntrega === "entrega" && !aCombinar) {
      entrega = C.num(cfg.taxaEntrega) || 0;
      const gratis = C.num(cfg.entregaGratisAcima);
      if (gratis && subtotal - desconto >= gratis) entrega = 0;
    }
    // Envio para outras cidades (Melhor Envio): valor da opção escolhida pelo cliente
    let semFrete = false, freteGratis = false;
    if (opcoes.tipoEntrega === "envio") {
      const f = opcoes.frete;
      if (!f || !(C.num(f.preco) >= 0)) semFrete = true;
      else {
        entrega = C.num(f.preco);
        const gratisEnvio = C.num(cfg.envioGratisAcima);
        if (gratisEnvio && subtotal - desconto >= gratisEnvio) { entrega = 0; freteGratis = true; }
      }
    }
    const total = Math.max(0, subtotal - desconto + entrega);
    const minimo = C.num(cfg.pedidoMinimo) || 0;
    return { subtotal, desconto, cupom, erroCupom, entrega, aCombinar, semFrete, freteGratis, total, abaixoMinimo: minimo > 0 && subtotal < minimo, minimo };
  };

  // ---------- Frete (Melhor Envio) ----------
  C.formatarCep = (s) => { const d = C.digitos(s).slice(0, 8); return d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d; };
  C.nomeFrete = (f) => (f.empresa && !String(f.nome).toLowerCase().includes(String(f.empresa).toLowerCase()) ? f.empresa + " " : "") + f.nome;
  C.prazoFrete = (prazo, cfg) => (C.num(prazo) || 0) + (C.num(cfg && cfg.envioPrazoExtra) || 0);
  C.envioAtivo = (cfg) => !!(cfg && cfg.envioAtivo && /^https:\/\/\S+$/.test(String(cfg.envioUrl || "").trim()));
  // Medidas por produto (cm / kg); sem cadastro usa o padrão da loja
  C.produtosFrete = (itens, cfg) => itens.map((i) => {
    const m = (k, padrao) => C.num(i.p && i.p[k]) || C.num(cfg[padrao]);
    return { id: i.p ? i.p.id : i.pid, peso: m("peso", "envioPesoPadrao") || 0.2, altura: m("altura", "envioAltura") || 5, largura: m("largura", "envioLargura") || 12, comprimento: m("comprimento", "envioComprimento") || 17, valor: Math.round(i.preco * 100) / 100, qtd: i.qtd };
  });

  C.mensagemPedido = (dados, itens, cliente, t) => {
    const cfg = dados.config || {};
    const L = [];
    L.push("*Novo pedido - " + (cfg.nome || "Loja") + "*");
    if (cliente.codigo) L.push("Pedido nº " + cliente.codigo);
    L.push("");
    itens.forEach((i) => {
      L.push(`${i.qtd}x ${i.nome}${i.variacao ? " (" + i.variacao + ")" : ""}${i.codigo ? " [" + i.codigo + "]" : ""} - ${C.dinheiro(i.preco * i.qtd)}`);
    });
    L.push("", "Subtotal: " + C.dinheiro(t.subtotal));
    if (t.desconto > 0) L.push(`Desconto${t.cupom ? " (" + t.cupom.codigo + ")" : ""}: -${C.dinheiro(t.desconto)}`);
    if (cliente.tipoEntrega === "entrega") L.push("Entrega: " + (t.aCombinar ? "a combinar" : t.entrega > 0 ? C.dinheiro(t.entrega) : "grátis"));
    if (cliente.tipoEntrega === "envio" && cliente.frete) L.push(`Frete: ${C.nomeFrete(cliente.frete)} - ${t.entrega > 0 ? C.dinheiro(t.entrega) : "grátis"}${cliente.frete.prazo ? " (até " + C.prazoFrete(cliente.frete.prazo, cfg) + " dias úteis)" : ""}`);
    L.push("*Total: " + C.dinheiro(t.total) + "*", "");
    L.push("Nome: " + (cliente.nome || ""));
    if (cliente.telefone) L.push("Telefone: " + cliente.telefone);
    if (cliente.cpf) L.push("CPF: " + cliente.cpf);
    if (cliente.tipoEntrega === "entrega") L.push("Entregar em: " + (cliente.endereco || ""));
    else if (cliente.tipoEntrega === "envio") L.push("Enviar para: " + (cliente.endereco || "") + (cliente.cidade ? " - " + cliente.cidade : "") + " - CEP " + C.formatarCep(cliente.cep));
    else L.push("Vou retirar na loja");
    if (cliente.pagamento) L.push("Pagamento: " + cliente.pagamento + (/pix/i.test(cliente.pagamento) && C.pixAtivo(cfg) ? " (QR Code gerado no site, " + C.dinheiro(t.total) + ")" : ""));
    if (cliente.troco) L.push("Troco para: " + cliente.troco);
    if (cliente.obs) L.push("Observação: " + cliente.obs);
    return L.join("\n");
  };

  // Garante que dados antigos ou incompletos tenham todos os campos
  // ---------- Pix (BR Code do Banco Central, "copia e cola") ----------
  const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  C.chavePix = (chave, tipo) => {
    const s = String(chave || "").trim();
    if (!s) return "";
    switch (tipo) {
      case "cpf": case "cnpj": return C.digitos(s);
      case "telefone": { let d = C.digitos(s); if (!d.startsWith("55") || d.length <= 11) d = "55" + d; return "+" + d; }
      case "email": return s.toLowerCase();
      default: return s;   // chave aleatória
    }
  };
  C.validarChavePix = (chave, tipo) => {
    const k = C.chavePix(chave, tipo);
    if (!k) return "Informe a chave Pix";
    if (tipo === "cpf" && k.length !== 11) return "CPF deve ter 11 dígitos";
    if (tipo === "cnpj" && k.length !== 14) return "CNPJ deve ter 14 dígitos";
    if (tipo === "telefone" && !/^\+55\d{10,11}$/.test(k)) return "Telefone com DDD, ex.: (31) 99260-0367";
    if (tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)) return "E-mail inválido";
    if (tipo === "aleatoria" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return "A chave aleatória tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";
    return "";
  };
  C.crc16 = (str) => {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  };
  // cfg: { chavePix, tipoChavePix, pixNome, pixCidade, nome }
  C.codigoPix = (cfg, valor, txid) => {
    const chave = C.chavePix(cfg.chavePix, cfg.tipoChavePix);
    if (!chave || !C.pixAtivo(cfg)) return "";
    const campo = (id, v) => id + String(v.length).padStart(2, "0") + v;
    const limpar = (s, max) => semAcento(s).toUpperCase().replace(/[^A-Z0-9 .-]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
    const nome = limpar(cfg.pixNome || cfg.razaoSocial || cfg.nome, 25) || "LOJA";
    const cidade = limpar(cfg.pixCidade, 15) || "BRASIL";
    const id = String(txid || "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
    let s = campo("00", "01")
      + campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave))
      + campo("52", "0000") + campo("53", "986")
      + (valor > 0 ? campo("54", (Math.round(valor * 100) / 100).toFixed(2)) : "")
      + campo("58", "BR") + campo("59", nome) + campo("60", cidade)
      + campo("62", campo("05", id))
      + "6304";
    return s + C.crc16(s);
  };
  C.pixAtivo = (cfg) => !!(cfg && cfg.chavePix && cfg.tipoChavePix && !C.validarChavePix(cfg.chavePix, cfg.tipoChavePix));

  // "https://www.MakeUpMais.com.br/" -> "makeupmais.com.br"; inválido -> ""
  C.dominioValido = (s) => {
    const d = String(s || "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/^www\./, "");
    return /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/.test(d) && !/\.github\.io$/.test(d) ? d : "";
  };

  C.normalizarDados = (d) => {
    const ex = window.LOJA_EXEMPLO || { config: {} };
    d = d && typeof d === "object" ? d : {};
    d.config = Object.assign({}, ex.config, d.config || {});
    d.categorias = Array.isArray(d.categorias) ? d.categorias : [];
    d.produtos = Array.isArray(d.produtos) ? d.produtos : [];
    d.cupons = Array.isArray(d.cupons) ? d.cupons : [];
    if (!Array.isArray(d.config.capas)) d.config.capas = [];
    if (d.config.banner && !d.config.capas.length) { d.config.capas.push({ img: d.config.banner, link: "" }); d.config.banner = ""; }
    if (C.num(d.config.intervaloCapa) === null || C.num(d.config.intervaloCapa) < 3) d.config.intervaloCapa = 15;
    d.produtos.forEach((p) => {
      p.imagens = Array.isArray(p.imagens) ? p.imagens : [];
      p.variacoes = Array.isArray(p.variacoes) ? p.variacoes : [];
      if (p.ativo === undefined) p.ativo = true;
    });
    return d;
  };

  window.Comum = C;
})();
