# Cálculo de Dose

Aplicativo desktop para Windows, desenvolvido em Electron.

## Calculadora por protocolo

Na mesma lista, cada tratamento pode conter de um a três produtos. Assim, um protocolo pode combinar tratamentos de produto único, mistura dupla e mistura tripla, sem mudar de calculadora ou de modo.

## Executar e testar

- `npm ci`: instalar dependências.
- `npm start`: abrir o aplicativo.
- `npm test`: testar os cálculos, a mistura de tratamentos e a exportação XLSX.
- Um push na branch `main` aciona a compilação do executável portátil para Windows 64 bits e publica o arquivo em Releases.

Os dados permanecem em `%APPDATA%\\Calculo de Dose\\dados.json`. O aplicativo preserva o histórico de versões anteriores e normaliza as siglas equivalentes ao WG para `WG` ao carregar dados legados.
