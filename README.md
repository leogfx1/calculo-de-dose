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
