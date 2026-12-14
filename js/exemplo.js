// Dados iniciais da loja (usados só até você salvar os seus).
window.LOJA_EXEMPLO = {
  versao: 1,
  config: {
    nome: "Minha Loja de Maquiagem",
    slogan: "Beleza com carinho, entrega rapidinho",
    descricao: "Maquiagem, skincare e acessórios. Faça seu pedido pelo site e finalize pelo WhatsApp.",
    logo: "",
    banner: "",
    capas: [],
    intervaloCapa: 15,
    corPrincipal: "#b0306e",
    whatsapp: "",
    instagram: "",
    email: "",
    endereco: "",
    horario: "Seg a Sáb, 9h às 19h",
    avisoTopo: "Frete grátis acima de R$ 150,00 na cidade",
    lojaFechada: false,
    mensagemFechada: "Estamos fechados no momento. Você pode montar o pedido e enviar, respondemos assim que abrirmos.",
    retirada: true,
    entrega: true,
    taxaEntrega: 8,
    entregaGratisAcima: 150,
    regioesEntrega: "Entregamos em toda a cidade",
    pedidoMinimo: 0,
    pagamentos: ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito"],
    chavePix: "",
    tipoChavePix: "",
    pixNome: "",
    pixCidade: "",
    mostrarEstoque: false,
    ocultarEsgotados: false,
    pedirTelefone: true,
    mensagemFinal: "Obrigada pelo pedido! Já vamos confirmar com você.",
    sobre: "",
    corSecundaria: "",
    telefone: "",
    tiktok: "",
    razaoSocial: "",
    cnpj: "",
    tituloDestaques: "Destaques",
    entregaACombinar: false,
    pedirCpf: false,
    dominio: "",
    envioAtivo: false,
    envioUrl: "",
    envioPesoPadrao: 0.2,
    envioAltura: 5,
    envioLargura: 12,
    envioComprimento: 17,
    envioPrazoExtra: 1,
    envioGratisAcima: null,
    envioTexto: ""
  },
  categorias: [
    { id: "c1", nome: "Lábios", ativa: true },
    { id: "c2", nome: "Olhos", ativa: true },
    { id: "c3", nome: "Pele", ativa: true },
    { id: "c4", nome: "Skincare", ativa: true }
  ],
  produtos: [
    {
      id: "p1", nome: "Batom Matte Longa Duração", codigo: "BAT001", marca: "Exemplo",
      descricao: "Acabamento matte, alta pigmentação e duração de até 12 horas.",
      preco: 39.9, precoPromo: 29.9, categoriaId: "c1", imagens: [],
      ativo: true, destaque: true, estoque: null,
      variacaoNome: "Cor",
      variacoes: [
        { id: "v1", nome: "Vermelho Clássico", preco: null, estoque: 5, ativa: true },
        { id: "v2", nome: "Nude Rosado", preco: null, estoque: 0, ativa: true },
        { id: "v3", nome: "Vinho", preco: null, estoque: 3, ativa: true }
      ]
    },
    {
      id: "p2", nome: "Máscara de Cílios Volume", codigo: "MAS010", marca: "Exemplo",
      descricao: "Volume e curvatura sem empelotar. Cor preta.",
      preco: 49.9, precoPromo: null, categoriaId: "c2", imagens: [],
      ativo: true, destaque: false, estoque: 12, variacaoNome: "", variacoes: []
    },
    {
      id: "p3", nome: "Base Líquida Cobertura Média", codigo: "BAS020", marca: "Exemplo",
      descricao: "Base de cobertura média com FPS 15. Frasco de 30 ml.",
      preco: 69.9, precoPromo: null, categoriaId: "c3", imagens: [],
      ativo: true, destaque: true, estoque: null,
      variacaoNome: "Tom",
      variacoes: [
        { id: "v1", nome: "Claro 01", preco: null, estoque: null, ativa: true },
        { id: "v2", nome: "Médio 03", preco: null, estoque: null, ativa: true },
        { id: "v3", nome: "Escuro 05", preco: 74.9, estoque: null, ativa: true }
      ]
    },
    {
      id: "p4", nome: "Sérum Vitamina C 30 ml", codigo: "SKN005", marca: "Exemplo",
      descricao: "Uniformiza o tom e ilumina a pele. Uso diário.",
      preco: 89.9, precoPromo: 79.9, categoriaId: "c4", imagens: [],
      ativo: true, destaque: false, estoque: 4, variacaoNome: "", variacoes: []
    }
  ],
  cupons: [
    { codigo: "BEMVINDA10", tipo: "%", valor: 10, minimo: 50, ativo: true }
  ]
};
