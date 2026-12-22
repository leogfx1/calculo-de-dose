(function (root) {
  "use strict";

  const sources = {
    hrac: "https://hracglobal.com/tools/2026-hrac-global-herbicide-moa-classification",
    hracLookup: "https://hracglobal.com/tools/classification-lookup",
    agrofit: "https://agrofit.agricultura.gov.br/agrofit_cons/principal_agrofit_cons",
    ppdb: "https://sitem.herts.ac.uk/aeru/ppdb/en/",
    ibamaSales: "https://www.gov.br/ibama/pt-br/assuntos/quimicos-e-biologicos/agrotoxicos/relatorios-de-comercializacao-de-agrotoxicos",
    embrapaSoy: "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/819168/1/ID7399.pdf",
    embrapaRice: "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1077448/1/GermaniAndresIntechPublicado.pdf",
    embrapaMaize: "https://www.alice.cnptia.embrapa.br/alice/bitstream/doc/1168111/1/Reuniao-tecnica-sul-brasileira-de-pesquisa-de-milho-e-sorgo-Eberson-Diedrich-Eicholz.pdf",
    embrapaCotton: "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1155388/1/Cultura-do-Algodao-no-Cerrado-1.pdf",
    anvisaTiafenacil: "https://www.gov.br/anvisa/pt-br/setorregulado/regularizacao/agrotoxicos/monografias/monografias-autorizadas/t/t79-tiafenacil.pdf",
    confianteLabel: "https://www.adapar.pr.gov.br/sites/adapar/arquivos_restritos/files/documento/2024-07/confiantebr.pdf",
    sumitomoRapidicil: "https://www.sumitomo-chem.co.jp/english/news/detail/20260702e.html",
    basfTirexor: "https://agriculture.basf.com/global/en/business-areas/crop-protection-and-seeds/weed-management/tirexor",
    basfReplexor: "https://agriculture.basf.com/br/pt/informacoes-a-imprensa/2026/processo-global-de-registro-do-novo-herbicida-ppo-replexor-active"
  };

  const ingredients = [
    {
      id:"glyphosate", name:"Glifosato", aliases:["glyphosate","glifosato sal de isopropilamina","glifosato sal de potassio","glifosato sal de amonio","glifosato sal de dimetilamina","glyphosate isopropylamine","glyphosate potassium salt","glyphosate ammonium salt"],
      hrac:"9", mechanism:"Inibição da enzima EPSPS, interrompendo a via do chiquimato e a síntese de aminoácidos aromáticos.", target:"EPSPS (5-enolpiruvilchiquimato-3-fosfato sintase)", chemicalGroup:"Derivados de glicina",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"2-4-d", name:"2,4-D", aliases:["2,4-dichlorophenoxyacetic acid","acido 2,4-diclorofenoxiacetico","2,4-d sal de amina","2,4-d sal de colina","2,4-d sal de dimetilamina","2,4-d sal de isopropilamina","2,4-d sal de colina"],
      hrac:"4", mechanism:"Herbicida auxínico sintético: provoca sinalização e respostas de crescimento desreguladas nas plantas suscetíveis.", target:"Sinalização de auxina (receptores TIR1/AFB)", chemicalGroup:"Fenoxicarboxilatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"glufosinate", name:"Glufosinato de amônio", aliases:["glufosinate-ammonium","glufosinate ammonium","glufosinate","glufosinato","glufosinato de amonio","glufosinate-p-ammonium"],
      hrac:"10", mechanism:"Inibição da glutamina sintetase, levando ao acúmulo de amônia e à interrupção de processos essenciais à fotossíntese.", target:"Glutamina sintetase (GS)", chemicalGroup:"Ácidos fosfínicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"picloram", name:"Picloram", aliases:["picloram potassium","picloram sal de potassio"],
      hrac:"4", mechanism:"Herbicida auxínico sintético que desregula o crescimento e o desenvolvimento de plantas suscetíveis.", target:"Sinalização de auxina (receptores TIR1/AFB)", chemicalGroup:"6-cloropicolinatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"atrazine", name:"Atrazina", aliases:["atrazine"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, impedindo a transferência de elétrons na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazinas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"clethodim", name:"Cletodim", aliases:["clethodim"],
      hrac:"1", mechanism:"Inibição da ACCase, bloqueando a síntese de lipídios necessária ao crescimento de gramíneas suscetíveis.", target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ciclohexanodionas (DIMs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/164.htm",
      physicochemical:{
        solubility:{value:"5.450",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Alta (PPDB)",consequence:"Apresenta elevada capacidade de dissolução em água. Isso, isoladamente, não determina lixiviação: sorção, degradação e características do solo também interferem."},
        logKow:{value:"1,50",unit:"Log P",conditions:"pH 7; 20 °C",interpretation:"Lipofilicidade baixa a intermediária",consequence:"Indica partição moderada para a fase orgânica. Não deve ser usado isoladamente para prever sorção no solo ou bioacumulação."},
        pKa:{value:"4,47",unit:"",conditions:"25 °C; ácido fraco",interpretation:"Composto ionizável",consequence:"Para a forma ácida, pH acima do pKa favorece a forma ionizada; isso pode modificar solubilidade e interação com o solo."},
        vaporPressure:{value:"0,0268",unit:"mPa",conditions:"20 °C",interpretation:"Baixa volatilidade (PPDB)",consequence:"Indica baixa tendência de passagem à fase gasosa nas condições de referência; não elimina deriva de gotas durante a pulverização."}
      }
    },
    {
      id:"diquat", name:"Diquate", aliases:["diquat","diquat dibromide","diquat dichloride","diquat dibrometo"],
      hrac:"22", mechanism:"Desvia elétrons do fotossistema I, promovendo a formação de espécies reativas de oxigênio e rápida destruição de membranas.", target:"Fotossistema I (desvio de elétrons)", chemicalGroup:"Bipiridílios (piridínios)",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"s-metolachlor", name:"S-metolacloro", aliases:["s-metolachlor","metolacloro","metolachlor"],
      hrac:"15", mechanism:"Inibição da síntese de ácidos graxos de cadeia muito longa (VLCFA), comprometendo a emergência e o crescimento inicial.", target:"Alongamento de ácidos graxos de cadeia muito longa (VLCFA)", chemicalGroup:"Cloroacetamidas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"ametryn", name:"Ametrina", aliases:["ametryn"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na atividade da proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazinas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"aminopyralid", name:"Aminopiralide", aliases:["aminopyralid","aminopyralid-potassium","aminopiralide potassico"],
      hrac:"4", mechanism:"Herbicida auxínico sintético que desregula o crescimento de plantas suscetíveis.", target:"Sinalização de auxina (receptores TIR1/AFB)", chemicalGroup:"6-cloropicolinatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"triclopyr", name:"Triclopir", aliases:["triclopyr","triclopyr butoxyethyl ester","triclopyr butotilico"],
      hrac:"4", mechanism:"Herbicida auxínico sintético, sistêmico, que provoca crescimento anormal e desregulação do desenvolvimento.", target:"Sinalização de auxina (receptores TIR1/AFB)", chemicalGroup:"Ácidos piridinocarboxílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"fluroxypyr", name:"Fluroxipir", aliases:["fluroxypyr","fluroxypyr-meptyl","fluroxipir-meptil"],
      hrac:"4", mechanism:"Herbicida auxínico sintético utilizado principalmente para o controle de plantas daninhas de folhas largas.", target:"Sinalização de auxina (receptores TIR1/AFB)", chemicalGroup:"Ácidos piridinocarboxílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/347.htm",
      physicochemical:{
        solubility:{value:"6.500",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Alta (PPDB)",consequence:"Indica elevada capacidade de dissolução em água. O potencial de mobilidade depende também de sorção, pH e degradação."},
        pKa:{value:"2,94",unit:"",conditions:"25 °C; ácido forte",interpretation:"Composto ácido ionizável",consequence:"Em pH acima do pKa, predomina a forma ionizada; isso pode alterar solubilidade e interação com superfícies do solo."},
        vaporPressure:{value:"0,0000038",unit:"mPa",conditions:"20 °C",interpretation:"Baixa volatilidade (PPDB)",consequence:"Indica baixa tendência de volatilização nas condições de referência. A deriva de gotas continua sendo um risco distinto."}
      }
    },
    {
      id:"terbuthylazine", name:"Terbutilazina", aliases:["terbuthylazine"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazinas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"clomazone", name:"Clomazona", aliases:["clomazone"],
      hrac:"13", mechanism:"Inibição da síntese de carotenoides, causando branqueamento de tecidos em desenvolvimento.", target:"1-desoxi-D-xilulose-5-fosfato sintase (DOXP sintase)", chemicalGroup:"Isoxazolidinonas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"A classificação de referência considera as plantas daninhas em pré-emergência. Algumas formulações específicas de clomazona microencapsulada (CS), como produtos cuja bula autoriza a aplicação em pós-emergência inicial da cultura, podem ser aplicadas com as plantas daninhas ainda não emergidas. Essa condição é vinculada à formulação e à bula, não deve ser generalizada para toda clomazona.",
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/168.htm",
      physicochemical:{
        solubility:{value:"1.212",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Alta (PPDB)",consequence:"Apresenta capacidade relevante de dissolução em água; a mobilidade real depende também da sorção e das condições do solo."},
        logKow:{value:"2,58",unit:"Log P",conditions:"pH 7; 20 °C",interpretation:"Lipofilicidade intermediária",consequence:"Indica partição para a fase orgânica maior que a de compostos com Log P baixo; não determina sozinho retenção ou bioacumulação."},
        pKa:{value:"Não aplicável",unit:"",conditions:"A ficha PPDB informa ausência de dissociação",interpretation:"Não ionizável nas condições reportadas",consequence:"A interpretação por pH/pKa não se aplica como para ácidos ou bases ionizáveis."},
        vaporPressure:{value:"1,91",unit:"mPa",conditions:"20 °C",interpretation:"A tabela PPDB reporta baixa volatilidade; o resumo da mesma ficha também recomenda atenção a deriva em aplicações diretas sobre solo/planta.",consequence:"Não usar apenas esse valor para prever deriva. Formulação, temperatura, superfície de aplicação e condições meteorológicas também importam."}
      }
    },
    {
      id:"halauxifen", name:"Halauxifeno-metílico", aliases:["halauxifen","halauxifen-methyl","halauxifen methyl","halauxifeno","halauxifeno metil","halauxifeno metilico","halauxifen metilico","halauxifen-methyl ester","halauxifen methyl ester","arylex"],
      hrac:"4", mechanism:"Atua como auxina sintética, desregulando a sinalização hormonal e o crescimento de plantas daninhas suscetíveis.", target:"Sinalização de auxina (mimetismo de auxina)", chemicalGroup:"6-arilpicolinatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/2631.htm",
      physicochemical:{
        solubility:{value:"3.070",unit:"mg/L",conditions:"20 °C; pH 7; halauxifeno-metílico",interpretation:"Alta (PPDB)",consequence:"Indica capacidade elevada de dissolução em água na condição reportada. A mobilidade no solo também depende da sorção, do pH e da degradação."},
        logKow:{value:"3,76",unit:"Log P",conditions:"pH 7; 20 °C; forma metílica",interpretation:"Lipofilicidade moderada a alta (PPDB)",consequence:"Indica partição relevante para a fase orgânica. Não deve ser interpretado isoladamente como medida de sorção ou mobilidade no solo."},
        koc:{value:"1.417",unit:"mL/g",conditions:"Dados regulatórios de adsorção ao carbono orgânico do solo (PPDB)",interpretation:"PPDB classifica a substância como ligeiramente móvel",consequence:"O valor indica retenção relevante pelo carbono orgânico do solo; a mobilidade real depende também das propriedades do solo e das condições ambientais."},
        vaporPressure:{value:"0,000015",unit:"mPa",conditions:"20 °C; forma metílica",interpretation:"Muito baixa volatilidade (PPDB)",consequence:"Indica tendência muito baixa de passagem à fase gasosa nas condições de referência. Deriva de gotas durante a pulverização é um fenômeno distinto."}
      }
    },
    {
      id:"haloxyfop", name:"Haloxifope-P", aliases:["haloxifop","haloxifope","haloxyfop","haloxyfope","haloxifop-p","haloxifope-p","haloxyfop-p","haloxyfope-p","haloxifop-p-metil","haloxifop-p-metilico","haloxifope-p-metilico","haloxyfop-p-methyl","haloxyfop-p-metil","haloxifop-methyl","haloxifop-metilico","haloxyfop-methyl","haloxyfop-metilico"],
      hrac:"1", mechanism:"Inibição da ACCase, interrompendo a biossíntese de lipídios em gramíneas suscetíveis.", target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"],
      physicochemicalSource:"https://www.fao.org/fileadmin/user_upload/IPM_Pesticide/JMPR/Evaluations/1995/haloxy.pdf",
      physicochemicalSourceLabel:"FAO/WHO JMPR (haloxifope-R-metílico)",
      physicochemical:{solubility:{value:"9,08",unit:"mg/L",conditions:"20 °C; água purificada; haloxifope-R-metílico",interpretation:"Baixa solubilidade em água",consequence:"O dado corresponde ao éster R-metílico; não deve ser trocado por valores da forma ácida ou de outros ésteres."},logKow:{value:"4,00",unit:"Log Pow",conditions:"20 °C; haloxifope-R-metílico",interpretation:"Lipofilicidade elevada",consequence:"Caracteriza a forma éster; após absorção, os ésteres são rapidamente hidrolisados ao ácido haloxifope."},vaporPressure:{value:"2,6",unit:"mPa",conditions:"20 °C; haloxifope-R-metílico; convertido de 2,6 × 10⁻⁵ hPa",interpretation:"Volatilidade moderada a baixa",consequence:"Valor do composto técnico puro; não prediz sozinho a volatilização de uma formulação aplicada no campo."}}}
    },
    {
      id:"quizalofop", name:"Quizalofope-P", aliases:["quizalofop-p","quizalofop-p-ethyl","quizalofop-p-etil","quizalofope-p-etilico","quizalofop-ethyl"],
      hrac:"1", mechanism:"Inibição da ACCase, comprometendo a síntese de lipídios em gramíneas suscetíveis.", target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
    },
    {
      id:"fluazifop", name:"Fluazifope-P", aliases:["fluazifop-p","fluazifop-p-butyl","fluazifop-p-butil","fluazifope-p-butilico"],
      hrac:"1", mechanism:"Inibição da ACCase, bloqueando a síntese de lipídios em gramíneas suscetíveis.", target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
    },
    {
      id:"imazethapyr", name:"Imazetapir", aliases:["imazethapyr","imazethapyr ammonium","imazetapir amonio"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.", target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Imidazolinonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"chlorimuron", name:"Clorimurom-etílico", aliases:["chlorimuron-ethyl","chlorimuron ethyl","clorimurom etilico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.", target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"diclosulam", name:"Diclosulam", aliases:["diclosulam"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.", target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Triazolopirimidinas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/1154.htm",
      physicochemical:{
        solubility:{value:"6,32",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Baixa (PPDB)",consequence:"Baixa solubilidade na condição de referência; o comportamento pode mudar com pH e propriedades do solo, portanto não permite concluir sozinho sobre mobilidade."},
        logKow:{value:"0,85",unit:"Log P",conditions:"pH 7; 20 °C",interpretation:"Baixa lipofilicidade relativa (PPDB)",consequence:"Indica partição moderada entre água e fase orgânica; não substitui a avaliação de sorção específica no solo."},
        pKa:{value:"4,0",unit:"",conditions:"25 °C; ácido fraco",interpretation:"Composto ácido ionizável",consequence:"Em pH acima do pKa, a forma ionizada tende a predominar; isso pode modificar solubilidade e interação com o solo."},
        vaporPressure:{value:"0,000000000667",unit:"mPa",conditions:"20 °C",interpretation:"Baixa volatilidade (PPDB)",consequence:"Indica tendência muito baixa de passar à fase gasosa nas condições de referência."}
      }
    },
    {
      id:"fomesafen", name:"Fomesafem", aliases:["fomesafen","fomesafen acid","fomesafene"],
      hrac:"14", mechanism:"Inibição da PPO, causando acúmulo de protoporfirina IX e peroxidação de membranas celulares.", target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/355.htm",
      physicochemical:{
        solubility:{value:"50",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Moderada (PPDB)",consequence:"Capacidade de dissolução intermediária na condição reportada. O transporte pela água também depende de pH, sorção e degradação."},
        logKow:{value:"-1,2",unit:"Log P",conditions:"pH 7; 20 °C",interpretation:"Baixa lipofilicidade (PPDB)",consequence:"Indica maior preferência relativa pela fase aquosa que compostos com Log P elevado; verificar a forma química avaliada."},
        pKa:{value:"2,83",unit:"",conditions:"25 °C; forma ácida",interpretation:"Ácido forte (PPDB)",consequence:"Em pH acima do pKa, predomina a forma ionizada, o que pode alterar solubilidade e comportamento de sorção."},
        vaporPressure:{value:"0,004",unit:"mPa",conditions:"20 °C",interpretation:"Baixa volatilidade (PPDB)",consequence:"Indica baixa tendência de volatilização nas condições de referência; não elimina deriva de gotas."}
      }
    },
    {
      id:"sulfentrazone", name:"Sulfentrazona", aliases:["sulfentrazone"],
      hrac:"14", mechanism:"Inibição da PPO, levando ao acúmulo de protoporfirina IX e à destruição oxidativa de membranas.", target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Triazolinonas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"flumioxazin", name:"Flumioxazina", aliases:["flumioxazin"],
      hrac:"14", mechanism:"Inibição da PPO, provocando peroxidação de lipídios e ruptura de membranas celulares.", target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"N-fenilftalimidas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"saflufenacil", name:"Saflufenacil", aliases:["saflufenacil"],
      hrac:"14", mechanism:"Inibição da PPO, promovendo acúmulo de protoporfirina IX e peroxidação de membranas.", target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Piridinedionas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"metribuzin", name:"Metribuzim", aliases:["metribuzin"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazinonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"mesotrione", name:"Mesotriona", aliases:["mesotrione"],
      hrac:"27", mechanism:"Inibição da HPPD, reduzindo a formação de plastoquinona e carotenoides e causando branqueamento.", target:"4-hidroxifenilpiruvato dioxigenase (HPPD)", chemicalGroup:"Tricetonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"nicosulfuron", name:"Nicossulfurom", aliases:["nicosulfuron"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.", target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas","Folhas largas"]
    },
    {
      id:"isoxaflutole", name:"Isoxaflutol", aliases:["isoxaflutole"],
      hrac:"27", mechanism:"Inibição da HPPD, reduzindo a síntese de carotenoides e provocando branqueamento de tecidos.", target:"4-hidroxifenilpiruvato dioxigenase (HPPD)", chemicalGroup:"Isoxazóis",
      weedStages:["Pré-emergência","Pós-emergência inicial"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"tembotrione", name:"Tembotriona", aliases:["tembotrione"],
      hrac:"27", mechanism:"Inibição da HPPD, comprometendo a produção de carotenoides e a proteção da clorofila.", target:"4-hidroxifenilpiruvato dioxigenase (HPPD)", chemicalGroup:"Tricetonas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"diuron", name:"Diurom", aliases:["diuron"],
      hrac:"7", mechanism:"Inibição do transporte de elétrons no fotossistema II, com ligação ao sítio da proteína D1.", target:"Proteína D1 do fotossistema II (sítio Histidine 215 / QB)", chemicalGroup:"Fenilureias",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/260.htm",
      physicochemical:{
        solubility:{value:"35,6",unit:"mg/L",conditions:"20 °C; pH 7",interpretation:"Moderada (PPDB)",consequence:"Dissolução intermediária em água na condição de referência. A possibilidade de transporte depende também da sorção e da persistência."},
        logKow:{value:"2,87",unit:"Log P",conditions:"pH 7; 20 °C",interpretation:"Lipofilicidade intermediária (PPDB)",consequence:"Indica partição relativa para a fase orgânica; não substitui medidas de Koc ou estudos específicos de sorção."},
        pKa:{value:"Não aplicável",unit:"",conditions:"PPDB informa ausência de dissociação",interpretation:"Não ionizável nas condições reportadas",consequence:"A interpretação por pH/pKa não se aplica como para ácidos ou bases ionizáveis."}
      }
    },
    {
      id:"hexazinone", name:"Hexazinona", aliases:["hexazinone"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazinonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"tebuthiuron", name:"Tebutiurom", aliases:["tebuthiuron"],
      hrac:"7", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Histidine 215 / QB)", chemicalGroup:"Ureias substituídas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"amicarbazone", name:"Amicarbazona", aliases:["amicarbazone"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II, interferindo na proteína D1.", target:"Proteína D1 do fotossistema II (sítio Serine 264 / QB)", chemicalGroup:"Triazolinonas",
      weedStages:["Pré-emergência","Pós-emergência inicial"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"metsulfuron", name:"Metsulfurom-metílico", aliases:["metsulfuron-methyl","metsulfurom metilico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.", target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"pyroxasulfone", name:"Piroxasulfona", aliases:["pyroxasulfone"],
      hrac:"15", mechanism:"Inibição da síntese de ácidos graxos de cadeia muito longa, afetando o desenvolvimento de plântulas.", target:"Alongamento de ácidos graxos de cadeia muito longa (VLCFA)", chemicalGroup:"Isoxazolinas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },

    {
      id:"acetochlor", name:"Acetocloro", aliases:["acetochlor","acetocloro"],
      hrac:"15", mechanism:"Inibição da biossíntese de ácidos graxos de cadeia muito longa (VLCFA), comprometendo a divisão celular e o desenvolvimento inicial das plântulas.",
      target:"Alongamento de ácidos graxos de cadeia muito longa (VLCFA)", chemicalGroup:"Cloroacetanilidas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/12.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"282","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Solubilidade moderada","consequence":"A mobilidade depende também da sorção e degradação."},"logKow":{"value":"4,14","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade elevada","consequence":"Indica partição relevante para a matéria orgânica."},"pKa":{"value":"Não aplicável","unit":"","conditions":"Molécula sem grupo ionizável relevante reportado","interpretation":"Não ionizável","consequence":"A interpretação por pKa não se aplica."},"vaporPressure":{"value":"0,022","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa nas condições de referência."},"koc":{"value":"156","unit":"mL/g","conditions":"Valor central do dossiê UE; faixa 28–377 mL/g","interpretation":"Sorção baixa a moderada","consequence":"A mobilidade pode variar significativamente entre solos."}}
    },
    {
      id:"alachlor", name:"Alacloro", aliases:["alachlor","alacloro"],
      hrac:"15", mechanism:"Inibição da biossíntese de ácidos graxos de cadeia muito longa (VLCFA), afetando a emergência e o crescimento inicial das plântulas.",
      target:"Alongamento de ácidos graxos de cadeia muito longa (VLCFA)", chemicalGroup:"Cloroacetanilidas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/17.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"240","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Solubilidade moderada","consequence":"A mobilidade depende também da sorção e degradação."},"logKow":{"value":"3,09","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade intermediária a elevada","consequence":"Indica afinidade pela fase orgânica."},"vaporPressure":{"value":"2,9","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade relativamente elevada","consequence":"A volatilidade e a deriva devem ser avaliadas com condições de aplicação; seguir a bula."},"koc":{"value":"335","unit":"mL/g","conditions":"Valor de literatura; PPDB","interpretation":"Sorção moderada","consequence":"A retenção depende das propriedades do solo e da matéria orgânica."}}
    },
    {
      id:"acifluorfen", name:"Acifluorfem-sódico", aliases:["acifluorfen","acifluorfen-sodium","acifluorfen sodium","acifluorfem","acifluorfem sodico","acifluorfem-sodico"],
      hrac:"14", mechanism:"Inibição da PPO, promovendo acúmulo de protoporfirina IX e peroxidação de membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/819.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"250.000","unit":"mg/L","conditions":"Valor reportado para a forma salina/condição da ficha; verificar forma química","interpretation":"Muito alta solubilidade na forma salina","consequence":"A base cadastra acifluorfem-sódico; valores da forma ácida e do sal não são intercambiáveis."},"logKow":{"value":"1,18","unit":"Log P","conditions":"Valor da forma ácida reportada na ficha de acifluorfem","interpretation":"Lipofilicidade baixa a intermediária","consequence":"A base registra o sal sódico; Log Kow da forma ácida não representa automaticamente o sal."},"pKa":{"value":"3,86","unit":"","conditions":"25 °C; forma ácida","interpretation":"Composto ácido ionizável","consequence":"A forma ionizada predomina em pH acima do pKa."},"vaporPressure":{"value":"0,133","unit":"mPa","conditions":"20 °C; forma reportada na ficha de acifluorfem","interpretation":"Baixa volatilidade","consequence":"O valor corresponde ao ingrediente na forma reportada pela fonte; conferir forma química."}}
    },
    {
      id:"bentazon", name:"Bentazona", aliases:["bentazon","bentazona","bentazon sodium","bentazon-sodium"],
      hrac:"6", mechanism:"Inibição do transporte de elétrons no fotossistema II por ligação ao complexo da proteína D1, interrompendo a fotossíntese em plantas suscetíveis.",
      target:"Proteína D1 do fotossistema II (sítio de ligação do grupo 6)", chemicalGroup:"Benzotiadiazinonas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Ciperáceas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/71.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemicalAdditionalSources:[{"label":"Estudo de sorção em diferentes solos","url":"https://pubmed.ncbi.nlm.nih.gov/12926884/"}],
      physicochemical:{"solubility":{"value":"7.112","unit":"mg/L","conditions":"20 °C; pH 7; bentazona (ácido)","interpretation":"Alta solubilidade em água","consequence":"A forma salina pode apresentar solubilidade diferente."},"logKow":{"value":"-0,46","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"A forma ionizada é mais hidrofílica."},"pKa":{"value":"3,51","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização aumenta com o pH e reduz a sorção em diversas condições."},"vaporPressure":{"value":"0,17","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"O potencial de volatilização é baixo nas condições de referência."},"koc":{"value":"2,4 (aniônica); 370,3 (neutra)","unit":"mL/g","conditions":"Valores normalizados por carbono orgânico das formas aniônica e neutra; dependentes do pH","interpretation":"Sorção fortemente dependente do pH","consequence":"A forma neutra sorve mais que a forma aniônica; não usar um único Koc sem considerar o pH."}}
    },
    {
      id:"carfentrazone", name:"Carfentrazona-etílica", aliases:["carfentrazone","carfentrazone-ethyl","carfentrazone ethyl","carfentrazona etilica","carfentrazona-etílica"],
      hrac:"14", mechanism:"Inibição da PPO, causando acúmulo de protoporfirina IX e rápida peroxidação de lipídios das membranas.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Triazolinonas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/123.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemicalAdditionalSources:[{"label":"Koc — Pacific Northwest Extension","url":"https://pnwhandbooks.org/node/55/carfentrazone"}],
      physicochemical:{"solubility":{"value":"29,3","unit":"mg/L","conditions":"20 °C; pH 7; carfentrazona-etílica","interpretation":"Solubilidade moderada","consequence":"Valor referente ao éster etílico."},"logKow":{"value":"3,7","unit":"Log P","conditions":"pH 7; 20 °C; carfentrazona-etílica","interpretation":"Lipofilicidade elevada","consequence":"Indica afinidade pela fase orgânica."},"pKa":{"value":"Não aplicável","unit":"","conditions":"Não há dissociação relevante reportada para o éster etílico","interpretation":"Não ionizável","consequence":"A interpretação por pKa não se aplica ao éster."},"vaporPressure":{"value":"0,011","unit":"mPa","conditions":"20 °C; carfentrazona-etílica","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa nas condições de referência."},"koc":{"value":"750","unit":"mL/g","conditions":"25 °C; estimativa de manual de extensão para carfentrazona-etílica","interpretation":"Sorção moderada","consequence":"Valor estimado, não um valor regulatório de dossiê."}}
    },
    {
      id:"flumetsulam", name:"Flumetsulam", aliases:["flumetsulam"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Triazolopirimidinas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://aeru.herts.ac.uk/aeru/ppdb/en/Reports/334.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"5.650","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Alta solubilidade em água","consequence":"A mobilidade potencial depende também do pH e da sorção no solo."},"logKow":{"value":"0,21","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Indica maior preferência relativa pela fase aquosa."},"pKa":{"value":"4,6","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização aumenta em pH acima do pKa e pode alterar sorção e mobilidade."},"vaporPressure":{"value":"3,70 × 10⁻⁷","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade muito baixa","consequence":"A pressão de vapor é muito baixa nas condições de referência."},"koc":{"value":"28","unit":"mL/g","conditions":"Valor central de literatura; faixa reportada 4,9–182 mL/g","interpretation":"Baixa sorção","consequence":"A baixa sorção pode favorecer mobilidade, especialmente em solos com baixo teor de carbono orgânico."}}
    },
    {
      id:"imazaquin", name:"Imazaquim", aliases:["imazaquin","imazaquim"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Imidazolinonas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/394.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemicalAdditionalSources:[{"label":"Estudo de sorção em solos tropicais","url":"https://academic.oup.com/etc/article-abstract/16/3/397/7840019"}],
      physicochemical:{"solubility":{"value":"102.000","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Muito alta solubilidade em água","consequence":"O valor é dependente do pH e da forma ionizada."},"logKow":{"value":"-1,09","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Predomínio de afinidade pela fase aquosa nas condições avaliadas."},"pKa":{"value":"3,45; 11,03","unit":"","conditions":"Valores reportados para as duas dissociações","interpretation":"Composto anfótero/ionizável","consequence":"O estado de ionização e a sorção variam com o pH do solo e da solução."},"vaporPressure":{"value":"7,0 × 10⁻¹⁰","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade muito baixa","consequence":"Não se espera volatilização relevante a partir do ingrediente ativo."},"koc":{"value":"38 ± 20 (aniônica); 1.110 ± 80 (neutra)","unit":"mL/g","conditions":"Valores normalizados por carbono orgânico para as formas aniônica e neutra, respectivamente; dependentes do pH","interpretation":"Sorção fortemente dependente do pH","consequence":"Não existe um único Koc representativo para todos os pHs; a forma neutra sorve mais que a forma aniônica."}}
    },
    {
      id:"imazapic", name:"Imazapique", aliases:["imazapic","imazapique"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese de valina, leucina e isoleucina.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Imidazolinonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/1152.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemical:{"solubility":{"value":"2.230","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Alta solubilidade em água","consequence":"A solubilidade e a mobilidade podem variar com pH."},"logKow":{"value":"0,393","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência relativa pela fase aquosa."},"pKa":{"value":"2,0; 3,6; 11,1","unit":"","conditions":"Valores reportados para as dissociações","interpretation":"Composto ionizável","consequence":"O estado de ionização varia amplamente com o pH."},"vaporPressure":{"value":"0,01","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa nas condições de referência."}}
    },
    {
      id:"lactofen", name:"Lactofem", aliases:["lactofen","lactofem"],
      hrac:"14", mechanism:"Inibição da PPO, levando ao acúmulo de protoporfirina IX e à destruição oxidativa das membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/1160.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemicalAdditionalSources:[{"label":"Koc estimado — Pacific Northwest Extension","url":"https://pnwhandbooks.org/node/55/lactofen"}],
      physicochemical:{"solubility":{"value":"0,5","unit":"mg/L","conditions":"20 °C","interpretation":"Muito baixa solubilidade em água","consequence":"A baixa solubilidade não substitui a avaliação de formulação e dispersão na calda."},"vaporPressure":{"value":"0,0093","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa nas condições de referência."},"koc":{"value":"10.000","unit":"mL/g","conditions":"Estimativa de manual de extensão","interpretation":"Sorção elevada","consequence":"Valor estimado; não equivale a um parâmetro regulatório específico de solo."}}
    },
    {
      id:"pendimethalin", name:"Pendimetalina", aliases:["pendimethalin","pendimetalina","pendimentalina"],
      hrac:"3", mechanism:"Inibição da organização dos microtúbulos, impedindo a divisão e o alongamento celular durante a germinação e o desenvolvimento inicial.",
      target:"Tubulina (polimerização dos microtúbulos)", chemicalGroup:"Dinitroanilinas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/511.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"0,33","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Muito baixa solubilidade em água","consequence":"A baixa solubilidade não determina sozinha a mobilidade; a forte sorção ao solo também é importante."},"logKow":{"value":"5,4","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade elevada","consequence":"Indica forte afinidade pela fase orgânica."},"vaporPressure":{"value":"3,34","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade relevante em comparação com muitos herbicidas","consequence":"Pode ocorrer perda por volatilização, especialmente em superfície; manejo e incorporação dependem da bula."}}
    },
    {
      id:"trifluralin", name:"Trifluralina", aliases:["trifluralin","trifluralina"],
      hrac:"3", mechanism:"Inibição da polimerização da tubulina e da formação de microtúbulos, comprometendo a divisão celular de plântulas.",
      target:"Tubulina (polimerização dos microtúbulos)", chemicalGroup:"Dinitroanilinas",
      weedStages:["Pré-semeadura incorporado","Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://unece.org/fileadmin/DAM/env/documents/2008/eb/EB/Trifluralin_RA%20dossier_proposal%20for%20submission%20to%20the%20UNECE%20POP%20Protocol.pdf",
      physicochemicalSourceLabel:"Dossiê UNECE / OSPAR",
      physicochemical:{"solubility":{"value":"0,221","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Muito baixa solubilidade em água","consequence":"A baixa solubilidade se combina com forte sorção ao carbono orgânico."},"logKow":{"value":"5,27","unit":"Log P","conditions":"20 °C","interpretation":"Lipofilicidade elevada","consequence":"Indica elevada afinidade pela fase orgânica."},"pKa":{"value":"Não aplicável","unit":"","conditions":"Substância não dissociável nas condições ambientais usuais","interpretation":"Não ionizável","consequence":"A interpretação por pKa não se aplica."},"vaporPressure":{"value":"9,5","unit":"mPa","conditions":"25 °C","interpretation":"Volatilidade relativamente elevada para um herbicida","consequence":"Pode ocorrer perda por volatilização; a incorporação e o manejo devem seguir a bula."},"koc":{"value":"6.457–13.490","unit":"mL/g","conditions":"Conversão de log Koc medido 3,81–4,13; OSPAR, sem dependência de pH reportada","interpretation":"Sorção muito elevada","consequence":"Faixa convertida de log Koc para Koc; retém-se fortemente no carbono orgânico do solo."}}
    },
    {
      id:"propaquizafop", name:"Propaquizafope", aliases:["propaquizafop","propaquizafope"],
      hrac:"1", mechanism:"Inibição da ACCase, bloqueando a síntese de ácidos graxos necessária ao crescimento de gramíneas suscetíveis.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/546.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemical:{"logKow":{"value":"4,78","unit":"Log P","conditions":"Valor reportado para a molécula técnica; faixa pH 4–9","interpretation":"Lipofilicidade elevada","consequence":"Indica maior afinidade relativa pela fase orgânica; não substitui Koc medido no solo."},"vaporPressure":{"value":"4,39 × 10⁻⁷","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade muito baixa","consequence":"A pressão de vapor do ingrediente ativo é muito baixa nas condições de referência."},"pKa":{"value":"Não aplicável","unit":"","conditions":"A ficha não indica dissociação relevante entre pH 4 e 9","interpretation":"Não ionizável na faixa avaliada","consequence":"A interpretação por pKa não é relevante nessa faixa de pH."}}
    },
    {
      id:"sethoxydim", name:"Setoxidim", aliases:["sethoxydim","setoxidim"],
      hrac:"1", mechanism:"Inibição da ACCase, interrompendo a biossíntese de lipídios em gramíneas suscetíveis.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ciclohexanodionas (DIMs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/589.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"4.700","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Alta solubilidade em água","consequence":"A dissolução em água é elevada na condição de referência; mobilidade depende também de sorção e degradação."},"logKow":{"value":"1,65","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade baixa a intermediária","consequence":"Aponta partição moderada entre água e fase orgânica."},"pKa":{"value":"4,58","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A proporção ionizada pode variar com o pH da solução."},"vaporPressure":{"value":"0,013","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"Baixa tendência de passagem à fase gasosa nas condições de referência."},"koc":{"value":"75","unit":"mL/g","conditions":"Valor típico de literatura; faixa geral reportada de 50–100 mL/g","interpretation":"Baixa sorção ao carbono orgânico","consequence":"Indica potencial de mobilidade relativamente maior, dependendo do solo."}}
    },
    {
      id:"penoxsulam", name:"Penoxsulam", aliases:["penoxsulam"],
      hrac:"2", mechanism:"Inibição da ALS, impedindo a síntese de aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Triazolopirimidina sulfonamidas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/512.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"408","unit":"mg/L","conditions":"19–20 °C; pH 7","interpretation":"Solubilidade moderada a alta","consequence":"Valor de referência; o pH pode alterar a solubilidade."},"logKow":{"value":"-0,602","unit":"Log P","conditions":"19 °C; pH 7","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência relativa pela fase aquosa."},"pKa":{"value":"5,1","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização aumenta com o pH e pode reduzir a sorção."},"vaporPressure":{"value":"2,49 × 10⁻¹¹","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade extremamente baixa","consequence":"Não se espera volatilização relevante do ingrediente ativo."},"koc":{"value":"76,8","unit":"mL/g","conditions":"Valor central do dossiê UE 2024; faixa 12,5–253 mL/g","interpretation":"Sorção baixa a moderada","consequence":"O comportamento pode variar conforme o solo; a sorção aumenta com a redução do pH."}}
    },
    {
      id:"cyhalofop", name:"Cialofope-butílico", aliases:["cyhalofop","cyhalofop-butyl","cyhalofop butyl","cialofop","cialofop butilico","cialofope butilico"],
      hrac:"1", mechanism:"Inibição da ACCase, comprometendo a síntese de lipídios e o crescimento de gramíneas suscetíveis, especialmente em arroz.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/193.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"0,44","unit":"mg/L","conditions":"20 °C; pH 7; cyhalofop-butílico","interpretation":"Baixa solubilidade em água","consequence":"O valor refere-se ao éster butílico, não ao ácido cyhalofop."},"logKow":{"value":"3,32","unit":"Log P","conditions":"pH 7; 20 °C; cyhalofop-butílico","interpretation":"Lipofilicidade elevada","consequence":"Indica afinidade pela fase orgânica; refere-se ao éster butílico."},"vaporPressure":{"value":"0,053","unit":"mPa","conditions":"25 °C; cyhalofop-butílico","interpretation":"Baixa volatilidade","consequence":"Valor reportado para o éster butílico."},"koc":{"value":"5.247","unit":"mL/g","conditions":"Valor linear central; dossiê UE reporta faixa de 2.066–9.637 mL/g","interpretation":"Sorção elevada","consequence":"Indica forte retenção pelo carbono orgânico do solo, nas condições dos estudos."}}
    },
    {
      id:"bispyribac", name:"Bispiribaque-sódico", aliases:["bispyribac","bispyribac-sodium","bispyribac sodium","bispiribaque sodico","bispiribaque-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Benzoatos de pirimidinila",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/83.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemicalAdditionalSources:[{"label":"Artigo brasileiro — solubilidade, pKa e Koc","url":"https://www.scielo.br/j/qn/a/gz89678ShDQcPrq7L6B3Vsy/?lang=en"},{"label":"Dados técnicos complementares","url":"https://www.unionagrochem.com/html/Herbicides/20171218/31.html"}],
      physicochemical:{"solubility":{"value":"73.300","unit":"mg/L","conditions":"25 °C; pH 7; bispiribaque-sódico","interpretation":"Muito alta solubilidade em água","consequence":"Valor para o sal sódico; não deve ser confundido com a solubilidade do ácido livre."},"logKow":{"value":"-1,03","unit":"Log P","conditions":"23–25 °C; pH 7; sal sódico","interpretation":"Baixa lipofilicidade","consequence":"Indica forte preferência pela fase aquosa."},"pKa":{"value":"3,05","unit":"","conditions":"Valor reportado para o sal sódico em literatura brasileira","interpretation":"Composto ionizável","consequence":"O estado de ionização depende do pH."},"vaporPressure":{"value":"5,05 × 10⁻⁶","unit":"mPa","conditions":"25 °C; sal sódico","interpretation":"Volatilidade muito baixa","consequence":"A pressão de vapor é muito baixa nas condições de referência."},"koc":{"value":"5.000","unit":"mL/g","conditions":"Valor citado em artigo brasileiro; condições e solo específicos do estudo","interpretation":"Sorção reportada como elevada","consequence":"Usar como referência bibliográfica, não como constante universal; o comportamento depende de solo e pH."}}
    },
    {
      id:"quinclorac", name:"Quincloraque", aliases:["quinclorac","quincloraque"],
      hrac:"4", mechanism:"Herbicida auxínico que altera o crescimento e pode estimular a produção de etileno e o acúmulo de cianeto em gramíneas suscetíveis.",
      target:"Sinalização de auxina (resposta associada a etileno)", chemicalGroup:"Ácidos quinolinocarboxílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/577.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemical:{"solubility":{"value":"0,065","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Muito baixa solubilidade na condição reportada","consequence":"O comportamento em água e solo também depende da ionização."},"logKow":{"value":"-1,15","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Indica maior afinidade relativa pela fase aquosa."},"pKa":{"value":"4,34","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização pode aumentar em pH acima do pKa."},"vaporPressure":{"value":"0,01","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa."},"koc":{"value":"50","unit":"mL/g","conditions":"Valor central de literatura; faixa geral 13–54 mL/g","interpretation":"Baixa sorção","consequence":"Pode apresentar mobilidade maior em solos com baixo carbono orgânico."}}
    },
    {
      id:"propanil", name:"Propanil", aliases:["propanil"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II por interação com a proteína D1, reduzindo a atividade fotossintética.",
      target:"Proteína D1 do fotossistema II (sítio QB)", chemicalGroup:"Anilidas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/545.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"95","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Solubilidade moderada","consequence":"O valor varia conforme a fonte e a condição experimental."},"logKow":{"value":"2,29","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade intermediária","consequence":"Indica partição moderada para a fase orgânica."},"pKa":{"value":"19,1","unit":"","conditions":"Valor reportado; não representa dissociação relevante em pH ambiental","interpretation":"Praticamente não ionizável em pH ambiental","consequence":"A molécula permanece predominantemente neutra nas condições usuais do solo."},"vaporPressure":{"value":"0,02","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"Baixa tendência de passagem à fase gasosa."},"koc":{"value":"149","unit":"mL/g","conditions":"Valor linear central reportado na PPDB","interpretation":"Sorção baixa a moderada","consequence":"A retenção depende da matéria orgânica e da textura do solo."}}
    },
    {
      id:"ethoxysulfuron", name:"Etoxissulfurom", aliases:["ethoxysulfuron","etoxissulfurom"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Ciperáceas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/281.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"5.000","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Alta solubilidade em água","consequence":"A mobilidade depende também da sorção e da degradação."},"logKow":{"value":"1,01","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade baixa a intermediária","consequence":"Indica partição moderada entre água e fase orgânica."},"pKa":{"value":"5,28","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização pode influenciar sorção e mobilidade."},"vaporPressure":{"value":"0,066","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"Baixa tendência de passagem à fase gasosa."}}
    },
    {
      id:"oxyfluorfen", name:"Oxifluorfem", aliases:["oxyfluorfen","oxifluorfem"],
      hrac:"14", mechanism:"Inibição da PPO, provocando acúmulo de protoporfirina IX e peroxidação de membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pré-emergência","Pós-emergência inicial"], spectrum:["Folhas largas","Folhas estreitas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/502.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemicalAdditionalSources:[{"label":"Koc estimado — Pacific Northwest Extension","url":"https://pnwhandbooks.org/node/8192/print"}],
      physicochemical:{"solubility":{"value":"0,116","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Muito baixa solubilidade em água","consequence":"Possui forte afinidade pela fase orgânica e partículas do solo."},"logKow":{"value":"4,86","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade elevada","consequence":"Indica forte partição para a fase orgânica."},"pKa":{"value":"Não aplicável","unit":"","conditions":"Não há dissociação relevante reportada","interpretation":"Não ionizável","consequence":"A interpretação por pKa não se aplica."},"vaporPressure":{"value":"0,026","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"Baixa tendência de passagem à fase gasosa."},"koc":{"value":"100.000","unit":"mL/g","conditions":"Estimativa média de manual de extensão; não é Kfoc da PPDB","interpretation":"Sorção muito elevada","consequence":"Valor estimado; a PPDB apresenta Kfoc em parâmetro separado, não intercambiável com Koc."}}
    },
    {
      id:"pyrithiobac", name:"Piritiobaque-sódico", aliases:["pyrithiobac","pyrithiobac-sodium","pyrithiobac sodium","piritiobaque sodico","piritiobaque-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Piridinooxibenzoatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/1029.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"728.000","unit":"mg/L","conditions":"20 °C; pH 7; piritiobaque-sódico","interpretation":"Muito alta solubilidade em água","consequence":"Valor para o sal sódico; a forma química e o pH são determinantes."},"logKow":{"value":"-0,84","unit":"Log P","conditions":"pH 7; 20 °C; sal sódico","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência pela fase aquosa."},"pKa":{"value":"2,34","unit":"","conditions":"25 °C; ácido forte","interpretation":"Composto ionizável","consequence":"O estado de ionização muda com o pH."},"vaporPressure":{"value":"4,80 × 10⁻⁶","unit":"mPa","conditions":"20 °C; valor de literatura","interpretation":"Volatilidade muito baixa","consequence":"A pressão de vapor é muito baixa nas condições de referência."}}
    },
    {
      id:"trifloxysulfuron", name:"Trifloxissulfurom-sódico", aliases:["trifloxysulfuron","trifloxysulfuron-sodium","trifloxysulfuron sodium","trifloxissulfurom sodico","trifloxissulfurom-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese de aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/1151.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"25.700","unit":"mg/L","conditions":"20 °C; pH 7; sal sódico","interpretation":"Muito alta solubilidade em água","consequence":"Valor para o sal sódico."},"logKow":{"value":"-0,42","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência pela fase aquosa."},"pKa":{"value":"4,76","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"A ionização pode alterar o comportamento no solo."},"vaporPressure":{"value":"0,001","unit":"mPa","conditions":"20 °C","interpretation":"Baixa volatilidade","consequence":"A pressão de vapor é baixa nas condições de referência."}}
    },
    {
      id:"foramsulfuron", name:"Foramsulfurom", aliases:["foramsulfuron","foramsulfurom"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas","Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/357.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"3.293","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Alta solubilidade em água","consequence":"A mobilidade depende do pH e da sorção ao solo."},"logKow":{"value":"-0,78","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência pela fase aquosa."},"pKa":{"value":"4,6","unit":"","conditions":"25 °C; ácido fraco","interpretation":"Composto ionizável","consequence":"O estado de ionização varia com o pH."},"vaporPressure":{"value":"4,2 × 10⁻⁸","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade extremamente baixa","consequence":"Não se espera volatilização relevante nas condições de referência."}}
    },
    {
      id:"iodosulfuron", name:"Iodosulfurom-metílico-sódico", aliases:["iodosulfuron","iodosulfuron-methyl-sodium","iodosulfuron methyl sodium","iodosulfurom metilico sodico","iodosulfurom-metilico-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"],
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/ppdb/en/Reports/401.htm",
      physicochemicalSourceLabel:"PPDB",
      physicochemical:{"solubility":{"value":"25.000","unit":"mg/L","conditions":"20 °C; pH 7; sal sódico","interpretation":"Muito alta solubilidade em água","consequence":"Valor para o sal sódico."},"logKow":{"value":"-0,70","unit":"Log P","conditions":"pH 7; 25 °C; sal sódico","interpretation":"Baixa lipofilicidade","consequence":"Indica preferência pela fase aquosa nas condições informadas."},"pKa":{"value":"3,22","unit":"","conditions":"25 °C","interpretation":"Composto ionizável","consequence":"A ionização pode alterar sorção e mobilidade."},"vaporPressure":{"value":"2,6 × 10⁻⁶","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade muito baixa","consequence":"A pressão de vapor é muito baixa."}}
    },
    {
      id:"tiafenacil", name:"Tiafenacil", aliases:["tiafenacil","confiantebr","confiante br","terrador"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), levando ao acúmulo de protoporfirina IX e à formação de espécies reativas de oxigênio sob luz, com peroxidação de membranas.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Uracila (imida N-fenílica)",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"A bula do ConfianteBR contempla dessecação pré-plantio e usos específicos de dessecação pré-colheita/desfolha. Alvos, estádios e culturas variam conforme a modalidade; seguir a bula vigente.",
      regulatoryNote:"Registrado no Brasil: ConfianteBR® (MAPA nº 20623). O cadastro do ingrediente ativo não substitui a consulta à bula do produto, à cultura e ao alvo autorizados.",
      regulatorySource:sources.confianteLabel,
      physicochemicalSource:"https://downloads.regulations.gov/EPA-HQ-OPP-2019-0413-0013/content.pdf",
      physicochemicalSourceLabel:"EPA — avaliação regulatória",
      physicochemicalAdditionalSources:[{label:"Minnesota Department of Agriculture — destino ambiental",url:"https://www.mda.state.mn.us/sites/default/files/docs/2021-02/tiafenacilreview.pdf"}],
      physicochemical:{"solubility":{"value":"110","unit":"mg/L","conditions":"20 °C; composto técnico","interpretation":"Solubilidade moderada","consequence":"Valor de avaliação regulatória do composto técnico."},"logKow":{"value":"2,0","unit":"Log P","conditions":"20 °C; composto técnico","interpretation":"Lipofilicidade intermediária","consequence":"Indica partição moderada entre água e fase orgânica."},"pKa":{"value":"10,4","unit":"","conditions":"25 °C; valor reportado em avaliação regulatória","interpretation":"Composto ionizável em pH elevado","consequence":"O estado de ionização deve ser interpretado em relação ao pH."},"vaporPressure":{"value":"≤1,48 × 10⁻⁵","unit":"mPa","conditions":"20 °C; limite superior convertido de Pa para mPa","interpretation":"Volatilidade muito baixa","consequence":"O valor corresponde a limite superior reportado pela avaliação regulatória."},"koc":{"value":"1.965","unit":"mL/g","conditions":"Koc; estudos regulatórios compilados pela MDA","interpretation":"Sorção elevada","consequence":"Indica retenção relevante pelo carbono orgânico do solo; o movimento de resíduos depende também dos metabólitos e das condições do local."},"soilHalfLife":{"value":"0,03–0,10","unit":"dias","conditions":"DT50 em solo aeróbio a 20 °C; MDA","interpretation":"Degradação muito rápida do composto original","consequence":"A MDA também reporta DT50 anaeróbio de 3,2–8,2 dias; os produtos de transformação podem ser mais persistentes que o ingrediente original."}}
    },
    {
      id:"epyrifenacil", name:"Epyrifenacil", aliases:["epyrifenacil","rapidicil","rapidicil active","empera","s-3100"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), comprometendo a biossíntese de tetrapirróis e provocando dano oxidativo às membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Imidas N-fenílicas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"A tecnologia Rapidicil® foi desenvolvida para aplicações foliares em pós-emergência das plantas daninhas, inclusive em dessecação antes da semeadura. As indicações brasileiras dependem de registro e bula aprovados.",
      regulatoryNote:"A Sumitomo informou que o dossiê foi submetido no Brasil e, em 2026, que ainda trabalhava no registro brasileiro. Não considerar como produto liberado para uso no país sem confirmação no AGROFIT.",
      regulatorySource:sources.sumitomoRapidicil,
      physicochemicalSource:"https://www.mda.state.mn.us/epyrifenacil",
      physicochemicalSourceLabel:"Minnesota Department of Agriculture / EPA",
      physicochemical:{"solubility":{"value":"3,91","unit":"mg/L","conditions":"20 °C; composto original S-3100","interpretation":"Baixa solubilidade em água","consequence":"Valor do composto original, não do metabólito ácido."},"logKow":{"value":"3,42","unit":"Log P","conditions":"20 °C; composto original S-3100","interpretation":"Lipofilicidade elevada","consequence":"Indica afinidade pela fase orgânica; não deve ser confundida com o Log Kow de metabólitos."},"pKa":{"value":"Não aplicável","unit":"","conditions":"O composto original é reportado como não ionizável","interpretation":"Não ionizável","consequence":"Não se espera alteração importante de carga por dissociação ácido-base nas condições usuais."},"vaporPressure":{"value":"1,3 × 10⁻¹⁰","unit":"mPa","conditions":"20 °C; convertido de Pa para mPa; composto original","interpretation":"Volatilidade extremamente baixa","consequence":"Valor de avaliação regulatória."},"koc":{"value":"184–428","unit":"mL/g","conditions":"Faixa reportada para o composto original; Minnesota Department of Agriculture","interpretation":"Sorção baixa a moderada","consequence":"A faixa indica variação entre estudos/solos; não é uma constante única."}}
    },
    {
      id:"trifludimoxazin", name:"Trifludimoxazin", aliases:["trifludimoxazin","trifludimoxazine","tirexor","tirexor active"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), bloqueando uma etapa da biossíntese de clorofila e causando necrose por dano às membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"1,3,5-triazinanodionas (família N-fenílica no HRAC)",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas"],
      applicationNote:"Ingrediente de ação residual e de dessecação, descrito para controle principalmente de folhas largas. A contribuição sobre gramíneas pode depender da mistura e da formulação.",
      regulatoryNote:"Tirexor® é uma tecnologia comercializada internacionalmente. A disponibilidade e o registro de produtos com trifludimoxazin no Brasil não foram confirmados nesta checagem; verificar o AGROFIT antes de qualquer recomendação.",
      regulatorySource:sources.basfTirexor,
      physicochemicalSource:"https://sitem.herts.ac.uk/aeru/iupac/Reports/3282.htm",
      physicochemicalSourceLabel:"PPDB / IUPAC",
      physicochemicalAdditionalSources:[{label:"Minnesota Department of Agriculture — propriedades e destino ambiental",url:"https://www.mda.state.mn.us/trifludimoxazin"}],
      physicochemical:{"solubility":{"value":"1,78","unit":"mg/L","conditions":"20 °C; pH 7","interpretation":"Baixa solubilidade em água","consequence":"A baixa solubilidade deve ser interpretada junto com a lipofilicidade e a formulação."},"logKow":{"value":"3,33","unit":"Log P","conditions":"pH 7; 20 °C","interpretation":"Lipofilicidade elevada","consequence":"Indica afinidade pela fase orgânica."},"vaporPressure":{"value":"1,1 × 10⁻⁷","unit":"mPa","conditions":"20 °C","interpretation":"Volatilidade extremamente baixa","consequence":"A pressão de vapor é muito baixa nas condições de referência."},"kfoc":{"value":"315–698","unit":"mL/g de carbono orgânico","conditions":"Kfoc (Freundlich); intervalo reportado pela MDA","interpretation":"Mobilidade moderada","consequence":"É Kfoc, não Koc linear; os dois coeficientes não devem ser tratados como equivalentes."},"soilHalfLife":{"value":"52 (laboratório); 14 (campo)","unit":"dias","conditions":"DT50 em solo aeróbio; laboratório a 20 °C e dissipação de campo; PPDB","interpretation":"Persistência variável conforme o método e as condições","consequence":"A MDA reporta 12–87 dias para metabolismo aeróbio em solo e 2,3–12,5 dias para dissipação de campo do composto original."}}
    },
    {
      id:"fendioxypyracil", name:"Fendioxypyracil", aliases:["fendioxypyracil","fendioxipiracila","replexor","replexor active"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), interrompendo a via de formação de clorofila e desencadeando estresse oxidativo e danos às membranas.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Derivado de piridina (éter ariloxifenílico)",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"Molécula sistêmica em desenvolvimento, estudada para controle em pós-emergência de folhas largas e gramíneas, incluindo espécies de difícil controle.",
      regulatoryNote:"A BASF iniciou o envio de dossiês regulatórios ao Brasil em julho de 2026. Os primeiros lançamentos comerciais foram projetados para 2030, sujeitos às aprovações; não é produto atualmente liberado para uso.",
      regulatorySource:sources.basfReplexor
    }
  ];

  function mechanismLabelFor(ingredient) {
    const target = normalize(ingredient.target);
    if (target.includes("epsps")) return "Inibidor da EPSPS";
    if (target.includes("glutamina sintetase")) return "Inibidor da GS";
    if (target.includes("acetil coa carboxilase")) return "Inibidor da ACCase";
    if (target.includes("protoporfirinogenio oxidase")) return "Inibidor da PPO";
    if (target.includes("acetolactato sintase")) return "Inibidor da ALS";
    if (target.includes("4 hidroxifenilpiruvato dioxigenase")) return "Inibidor da HPPD";
    if (target.includes("proteina d1 do fotossistema ii")) return "Inibidor do FSII";
    if (target.includes("fotossistema i")) return "Desviador de elétrons do FSI";
    if (target.includes("alongamento de acidos graxos")) return "Inibidor da síntese de VLCFA";
    if (target.includes("tubulina")) return "Inibidor da formação de microtúbulos";
    if (target.includes("desoxi d xilulose")) return "Inibidor da síntese de carotenoides";
    if (target.includes("sinalizacao de auxina")) return "Herbicida auxínico";
    return "Mecanismo não cadastrado";
  }

  ingredients.forEach(function (ingredient) {
    ingredient.mechanismLabel = mechanismLabelFor(ingredient);
  });

  function normalize(value) {
    return String(value == null ? "" : value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
  }

  function find(name) {
    const query = normalize(name);
    if (!query) return null;
    for (const ingredient of ingredients) {
      const names = [ingredient.name].concat(ingredient.aliases || []);
      for (const alias of names) {
        const candidate = normalize(alias);
        if (candidate && (query === candidate || query.indexOf(candidate + " ") === 0)) return ingredient;
      }
    }
    return null;
  }

  const database = { version:"2026-12-21", sources:sources, ingredients:ingredients, normalize:normalize, find:find };
  root.WEEDLAB_HERBICIDE_DATABASE = database;
  if (typeof module !== "undefined" && module.exports) module.exports = database;
})(typeof window !== "undefined" ? window : globalThis);
