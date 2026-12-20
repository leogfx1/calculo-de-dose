# Canal público de atualização do WeedLab para Windows

O repositório de desenvolvimento do WeedLab permanece privado. O aplicativo consulta apenas o manifesto e os executáveis publicados no repositório público leogfx1/weedlab-updates.

## Configuração única necessária

1. No GitHub, crie um repositório **público** chamado weedlab-updates na conta leogfx1 e marque a opção para inicializá-lo com um README. A Release precisa de um repositório com um commit inicial.
2. Crie um token Fine-grained do GitHub com acesso somente a esse repositório e permissão **Contents: Read and write**.
3. No repositório privado calculo-de-dose, abra **Settings → Secrets and variables → Actions** e crie o secret WEEDLAB_RELEASE_TOKEN com esse token.
4. Abra **Actions → Publish WeedLab Windows Update → Run workflow**. Na primeira publicação, use a versão 2.1.1 e informe as notas da versão.
5. A workflow compila o executável portátil, gera o latest.json com SHA-256 e publica ambos como ativos da Release pública.

## Publicar as próximas atualizações

Quando uma nova versão estiver pronta, altere o número em package.json (por exemplo, 2.1.2), atualize o código, rode os testes e execute a workflow **Publish WeedLab Windows Update** com a próxima versão maior.

A workflow define a versão do pacote no ambiente de compilação, gera WeedLab.exe e publica latest.json e o executável na mesma Release. O aplicativo consulta:
https://github.com/leogfx1/weedlab-updates/releases/latest/download/latest.json

## Primeira migração

Versões antigas ainda não contêm o mecanismo de atualização. Cada usuário precisará instalar manualmente uma vez a primeira versão que já contém o atualizador (2.1.1). A partir dessa versão, as próximas atualizações poderão ser baixadas e instaladas dentro do WeedLab.

## Segurança e dados

- O aplicativo aceita apenas pacotes WeedLab.exe publicados no caminho do repositório de distribuição esperado.
- O SHA-256 do pacote é conferido antes de disponibilizar a instalação.
- O atualizador mantém o executável anterior como WeedLab.exe.previous na mesma pasta, permitindo recuperação manual.
- Os dados continuam em %APPDATA%\Calculo de Dose\dados.json; o atualizador não altera essa pasta.
- O token de publicação fica somente nos GitHub Actions Secrets. Nunca deve ser incluído no código do aplicativo.
