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
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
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
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"alachlor", name:"Alacloro", aliases:["alachlor","alacloro"],
      hrac:"15", mechanism:"Inibição da biossíntese de ácidos graxos de cadeia muito longa (VLCFA), afetando a emergência e o crescimento inicial das plântulas.",
      target:"Alongamento de ácidos graxos de cadeia muito longa (VLCFA)", chemicalGroup:"Cloroacetanilidas",
      weedStages:["Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"acifluorfen", name:"Acifluorfem-sódico", aliases:["acifluorfen","acifluorfen-sodium","acifluorfen sodium","acifluorfem","acifluorfem sodico","acifluorfem-sodico"],
      hrac:"14", mechanism:"Inibição da PPO, promovendo acúmulo de protoporfirina IX e peroxidação de membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"bentazon", name:"Bentazona", aliases:["bentazon","bentazona","bentazon sodium","bentazon-sodium"],
      hrac:"6", mechanism:"Inibição do transporte de elétrons no fotossistema II por ligação ao complexo da proteína D1, interrompendo a fotossíntese em plantas suscetíveis.",
      target:"Proteína D1 do fotossistema II (sítio de ligação do grupo 6)", chemicalGroup:"Benzotiadiazinonas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Ciperáceas"]
    },
    {
      id:"carfentrazone", name:"Carfentrazona-etílica", aliases:["carfentrazone-ethyl","carfentrazone ethyl","carfentrazona etilica","carfentrazona-etílica"],
      hrac:"14", mechanism:"Inibição da PPO, causando acúmulo de protoporfirina IX e rápida peroxidação de lipídios das membranas.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Triazolinonas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"flumetsulam", name:"Flumetsulam", aliases:["flumetsulam"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Triazolopirimidinas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas"]
    },
    {
      id:"imazaquin", name:"Imazaquim", aliases:["imazaquin","imazaquim"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Imidazolinonas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"imazapic", name:"Imazapique", aliases:["imazapic","imazapique"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese de valina, leucina e isoleucina.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Imidazolinonas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"lactofen", name:"Lactofem", aliases:["lactofen","lactofem"],
      hrac:"14", mechanism:"Inibição da PPO, levando ao acúmulo de protoporfirina IX e à destruição oxidativa das membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"pendimethalin", name:"Pendimetalina", aliases:["pendimethalin","pendimetalina","pendimentalina"],
      hrac:"3", mechanism:"Inibição da organização dos microtúbulos, impedindo a divisão e o alongamento celular durante a germinação e o desenvolvimento inicial.",
      target:"Tubulina (polimerização dos microtúbulos)", chemicalGroup:"Dinitroanilinas",
      weedStages:["Pré-emergência","Pré-semeadura incorporado"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"trifluralin", name:"Trifluralina", aliases:["trifluralin","trifluralina"],
      hrac:"3", mechanism:"Inibição da polimerização da tubulina e da formação de microtúbulos, comprometendo a divisão celular de plântulas.",
      target:"Tubulina (polimerização dos microtúbulos)", chemicalGroup:"Dinitroanilinas",
      weedStages:["Pré-semeadura incorporado","Pré-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"propaquizafop", name:"Propaquizafope", aliases:["propaquizafop","propaquizafope"],
      hrac:"1", mechanism:"Inibição da ACCase, bloqueando a síntese de ácidos graxos necessária ao crescimento de gramíneas suscetíveis.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
    },
    {
      id:"sethoxydim", name:"Setoxidim", aliases:["sethoxydim","setoxidim"],
      hrac:"1", mechanism:"Inibição da ACCase, interrompendo a biossíntese de lipídios em gramíneas suscetíveis.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ciclohexanodionas (DIMs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
    },
    {
      id:"penoxsulam", name:"Penoxsulam", aliases:["penoxsulam"],
      hrac:"2", mechanism:"Inibição da ALS, impedindo a síntese de aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Triazolopirimidina sulfonamidas",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"]
    },
    {
      id:"cyhalofop", name:"Cialofope-butílico", aliases:["cyhalofop-butyl","cyhalofop butyl","cialofop butilico","cialofope butilico"],
      hrac:"1", mechanism:"Inibição da ACCase, comprometendo a síntese de lipídios e o crescimento de gramíneas suscetíveis, especialmente em arroz.",
      target:"Acetil-CoA carboxilase (ACCase)", chemicalGroup:"Ariloxifenoxipropionatos (FOPs)",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas"]
    },
    {
      id:"bispyribac", name:"Bispiribaque-sódico", aliases:["bispyribac-sodium","bispyribac sodium","bispiribaque sodico","bispiribaque-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Benzoatos de pirimidinila",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"]
    },
    {
      id:"quinclorac", name:"Quincloraque", aliases:["quinclorac","quincloraque"],
      hrac:"4", mechanism:"Herbicida auxínico que altera o crescimento e pode estimular a produção de etileno e o acúmulo de cianeto em gramíneas suscetíveis.",
      target:"Sinalização de auxina (resposta associada a etileno)", chemicalGroup:"Ácidos quinolinocarboxílicos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"propanil", name:"Propanil", aliases:["propanil"],
      hrac:"5", mechanism:"Inibição do transporte de elétrons no fotossistema II por interação com a proteína D1, reduzindo a atividade fotossintética.",
      target:"Proteína D1 do fotossistema II (sítio QB)", chemicalGroup:"Anilidas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"ethoxysulfuron", name:"Etoxissulfurom", aliases:["ethoxysulfuron","etoxissulfurom"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Ciperáceas"]
    },
    {
      id:"oxyfluorfen", name:"Oxifluorfem", aliases:["oxyfluorfen","oxifluorfem"],
      hrac:"14", mechanism:"Inibição da PPO, provocando acúmulo de protoporfirina IX e peroxidação de membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Éteres difenílicos",
      weedStages:["Pré-emergência","Pós-emergência inicial"], spectrum:["Folhas largas","Folhas estreitas"]
    },
    {
      id:"pyrithiobac", name:"Piritiobaque-sódico", aliases:["pyrithiobac-sodium","pyrithiobac sodium","piritiobaque sodico","piritiobaque-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Piridinooxibenzoatos",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"trifloxysulfuron", name:"Trifloxissulfurom-sódico", aliases:["trifloxysulfuron-sodium","trifloxysulfuron sodium","trifloxissulfurom sodico","trifloxissulfurom-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese de aminoácidos de cadeia ramificada e o crescimento de plantas suscetíveis.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas","Ciperáceas"]
    },
    {
      id:"foramsulfuron", name:"Foramsulfurom", aliases:["foramsulfuron","foramsulfurom"],
      hrac:"2", mechanism:"Inibição da ALS, interrompendo a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas estreitas","Folhas largas"]
    },
    {
      id:"iodosulfuron", name:"Iodosulfurom-metílico-sódico", aliases:["iodosulfuron-methyl-sodium","iodosulfuron methyl sodium","iodosulfurom metilico sodico","iodosulfurom-metilico-sodico"],
      hrac:"2", mechanism:"Inibição da ALS, bloqueando a síntese dos aminoácidos de cadeia ramificada.",
      target:"Acetolactato sintase (ALS/AHAS)", chemicalGroup:"Sulfonilureias",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas"]
    },
    {
      id:"tiafenacil", name:"Tiafenacil", aliases:["tiafenacil","confiantebr","confiante br","terrador"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), levando ao acúmulo de protoporfirina IX e à formação de espécies reativas de oxigênio sob luz, com peroxidação de membranas.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Uracila (imida N-fenílica)",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"A bula do ConfianteBR contempla dessecação pré-plantio e usos específicos de dessecação pré-colheita/desfolha. Alvos, estádios e culturas variam conforme a modalidade; seguir a bula vigente.",
      regulatoryNote:"Registrado no Brasil: ConfianteBR® (MAPA nº 20623). O cadastro do ingrediente ativo não substitui a consulta à bula do produto, à cultura e ao alvo autorizados.",
      regulatorySource:sources.confianteLabel
    },
    {
      id:"epyrifenacil", name:"Epyrifenacil", aliases:["epyrifenacil","rapidicil","rapidicil active","empera","s-3100"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), comprometendo a biossíntese de tetrapirróis e provocando dano oxidativo às membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"Imidas N-fenílicas",
      weedStages:["Pós-emergência"], spectrum:["Folhas largas","Folhas estreitas"],
      applicationNote:"A tecnologia Rapidicil® foi desenvolvida para aplicações foliares em pós-emergência das plantas daninhas, inclusive em dessecação antes da semeadura. As indicações brasileiras dependem de registro e bula aprovados.",
      regulatoryNote:"A Sumitomo informou que o dossiê foi submetido no Brasil e, em 2026, que ainda trabalhava no registro brasileiro. Não considerar como produto liberado para uso no país sem confirmação no AGROFIT.",
      regulatorySource:sources.sumitomoRapidicil
    },
    {
      id:"trifludimoxazin", name:"Trifludimoxazin", aliases:["trifludimoxazin","trifludimoxazine","tirexor","tirexor active"],
      hrac:"14", mechanism:"Inibição da protoporfirinogênio oxidase (PPO), bloqueando uma etapa da biossíntese de clorofila e causando necrose por dano às membranas celulares.",
      target:"Protoporfirinogênio oxidase (PPO)", chemicalGroup:"1,3,5-triazinanodionas (família N-fenílica no HRAC)",
      weedStages:["Pré-emergência","Pós-emergência"], spectrum:["Folhas largas"],
      applicationNote:"Ingrediente de ação residual e de dessecação, descrito para controle principalmente de folhas largas. A contribuição sobre gramíneas pode depender da mistura e da formulação.",
      regulatoryNote:"Tirexor® é uma tecnologia comercializada internacionalmente. A disponibilidade e o registro de produtos com trifludimoxazin no Brasil não foram confirmados nesta checagem; verificar o AGROFIT antes de qualquer recomendação.",
      regulatorySource:sources.basfTirexor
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
