# Cálculo de Dose — aplicativo desktop Windows

Este repositório compila e publica **um único arquivo `Calculo de Dose.exe`** para Windows 10/11 de 64 bits.

## O que o usuário final recebe

Somente `Calculo de Dose.exe`. O executável inclui o runtime Python e o Tkinter necessários. Não requer Python, navegador, bibliotecas, internet ou Microsoft Excel instalado.

## Compilação automática

Cada atualização na branch `main` aciona GitHub Actions em uma máquina Windows. O fluxo:

1. Instala PyInstaller na máquina de compilação (não no computador do usuário final).
2. Executa os testes das fórmulas e da exportação XLSX.
3. Confirma que Tkinter está disponível.
4. Gera `dist/Calculo de Dose.exe` como arquivo único, sem console.
5. Publica o `.exe` diretamente como ativo de uma GitHub Release — sem ZIP.

Acesse **Releases** no GitHub e baixe o ativo `Calculo de Dose.exe`.

## Dados locais e privacidade

Produtos, histórico e preferências são armazenados em `%APPDATA%\Calculo de Dose\dados.json`. A exportação XLSX é produzida pelo próprio aplicativo, sem dependência do Excel. Nenhum cálculo precisa ser enviado à internet.

## Código-fonte

- `calculo_dose_app.py`: interface desktop Tkinter.
- `calculo_dose_core.py`: cálculo, cadastro, persistência, backup e geração XLSX.
- `Calculo_de_Dose.spec`: configuração de executável one-file.
- `testar_calculos.py`: testes automáticos.
- `.github/workflows/build-windows.yml`: compilação e publicação automatizadas.
