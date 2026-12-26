# WeedLab

Aplicativo desktop para pesquisa e experimentação em plantas daninhas, desenvolvido em Electron.

## Recursos

- Cálculo de doses de herbicidas por recipiente.
- Organização de tratamentos e protocolos de aplicação.
- Curvas dose-resposta e protocolos de curvas.
- Fichas de avaliação experimental vinculadas a protocolos ou independentes.
- Registro de avaliações por variável, época e repetição.
- Delineamentos DIC e DBC, com configuração de experimentos fatoriais.
- Exportação de dados brutos em formato longo para análise no R.
- Relatórios Excel para consulta e organização dos cálculos.

## Executar e testar

- `npm install`: instalar dependências.
- `npm start`: abrir o aplicativo.
- `npm test`: testar os cálculos, a exportação XLSX e a estrutura dos relatórios para R.
- Um push na branch `main` aciona a compilação do executável portátil para Windows 64 bits e publica o arquivo em Releases.

## Dados e compatibilidade

Os dados continuam em `%APPDATA%\\Calculo de Dose\\dados.json`. Esse caminho histórico é mantido intencionalmente para preservar protocolos, produtos e fichas salvos nas versões anteriores do Cálculo de Dose.


## Módulo de análise estatística (em implementação)

A branch feature/statistical-analysis-web contém a primeira etapa do módulo independente de análise estatística. O núcleo de cálculos é compartilhado entre a aplicação Electron e a tela Web.

### Recursos presentes nesta etapa

- Importação de arquivos .xlsx (primeira aba), .csv e .tsv, além de colagem direta de dados.
- Ação “Analisar estatisticamente” diretamente na ficha de avaliação: envia a variável e a época selecionadas, preserva DIC/DBC, tratamentos e repetições, preenche a ANOVA e executa a análise sem exportação intermediária.
- ANOVA de um fator para DIC e DBC.
- Comparações de médias Tukey HSD e Duncan.
- Correlação de Pearson e Spearman.
- Qui-quadrado de independência para variáveis categóricas.
- PCA com padronização ou apenas centralização.
- Ajuste log-logístico LL.3 e LL.4, com estimativas ED10, ED50, ED80 e ED90.
- Gráficos com observações individuais, curvas ajustadas e exportação SVG.
- Impressão do relatório pelo navegador, com opção de salvar como PDF.
- Build estático do espaço de análise para hospedagem no Vercel.

### Executar

- npm install: instalar dependências.
- npm start: abrir a aplicação desktop.
- npm test: executar os testes existentes e os testes do núcleo estatístico.
- npm run build:web: gerar o diretório dist para hospedagem estática.

### Escopo ainda pendente

Esta é uma primeira entrega funcional, não a conclusão de todas as análises planejadas. Permanecem para as próximas etapas:

- ANOVA fatorial e análise de interações.
- Dunnett e Scott-Knott.
- Diagnósticos de pressuposições e resíduos.
- Intervalos de confiança dos parâmetros e das doses efetivas na DRC.
- Comparação formal de curvas e populações.
- Relatório científico PDF com paginação e figuras de alta resolução, além da impressão atual.
- Integração das análises salvas ao banco de dados e aos backups principais do WeedLab.
- ANOVA fatorial completa a partir das fichas fatoriais; até lá, as combinações são analisadas como tratamentos em uma via e o módulo exibe um aviso explícito.

A versão Web desta primeira etapa publica o espaço de análise estatística; os demais módulos do WeedLab ainda dependem de recursos específicos do Electron e serão adaptados em uma etapa posterior. Os dados desta tela permanecem no armazenamento local do navegador.
