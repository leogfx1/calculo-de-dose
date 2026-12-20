using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;

internal static class Program
{
    private static string? _logPath;

    public static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--self-test") return SelfTest();
        if (args.Length != 9 || args[0] != "--install")
        {
            Console.Error.WriteLine("Parâmetros inválidos para WeedLabUpdater.");
            return 2;
        }

        string targetPath = Path.GetFullPath(args[1]);
        string sourcePath = Path.GetFullPath(args[2]);
        string expectedSha256 = args[3].Trim().ToLowerInvariant();
        if (!long.TryParse(args[4], out long expectedSize) || expectedSize <= 0)
            return Fail("Tamanho do pacote inválido.", null);
        if (!int.TryParse(args[5], out int parentProcessId) || parentProcessId <= 0)
            return Fail("PID do WeedLab inválido.", null);

        string readyPath = Path.GetFullPath(args[6]);
        _logPath = Path.GetFullPath(args[7]);
        string version = args[8];
        string? backupPath = null;
        bool originalMoved = false;
        bool updateLaunched = false;

        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_logPath)!);
            Log("AUXILIAR_NATIVO_INICIADO");
            Log("Versão de destino: " + version);
            Log("Executável de destino: " + targetPath);
            Log("Pacote baixado: " + sourcePath);
            Log("PID principal do WeedLab: " + parentProcessId);

            if (!OperatingSystem.IsWindows())
                throw new PlatformNotSupportedException("O auxiliar de atualização só funciona no Windows.");
            if (!Path.GetFileName(targetPath).Equals("WeedLab.exe", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("O executável de destino deve se chamar WeedLab.exe.");
            if (!File.Exists(targetPath))
                throw new FileNotFoundException("O executável instalado não foi encontrado.", targetPath);
            if (!File.Exists(sourcePath))
                throw new FileNotFoundException("O pacote baixado não foi encontrado.", sourcePath);
            if (!IsSha256(expectedSha256))
                throw new InvalidDataException("O hash SHA-256 esperado é inválido.");

            VerifyFile(sourcePath, expectedSize, expectedSha256);
            Directory.CreateDirectory(Path.GetDirectoryName(readyPath)!);
            if (File.Exists(readyPath)) File.Delete(readyPath);
            Log("Pacote recebido e validado antes do encerramento do aplicativo.");
            File.WriteAllText(readyPath, "WEEDLAB_UPDATER_READY", new UTF8Encoding(false));
            Log("SINAL_READY_GRAVADO");

            WaitForParentExit(parentProcessId);
            Log("Processo principal encerrado. Iniciando substituição.");

            backupPath = targetPath + ".previous";
            ReplaceFileWithBackup(targetPath, sourcePath, expectedSize, expectedSha256, ref originalMoved);
            Log("Executável substituído e hash conferido. Backup: " + backupPath);

            using Process? launched = Process.Start(new ProcessStartInfo
            {
                FileName = targetPath,
                WorkingDirectory = Path.GetDirectoryName(targetPath)!,
                UseShellExecute = true
            });
            if (launched is null)
                throw new InvalidOperationException("O Windows não retornou um processo ao reabrir o WeedLab.");
            Log("Nova versão iniciada. PID: " + launched.Id);
            if (launched.WaitForExit(8000))
                throw new InvalidOperationException("A nova versão encerrou durante a verificação inicial (código " + launched.ExitCode + ").");

            updateLaunched = true;
            TryDelete(sourcePath);
            TryDelete(readyPath);
            Log("ATUALIZACAO_CONCLUIDA");
            return 0;
        }
        catch (Exception ex)
        {
            Log("FALHA: " + ex);
            Console.Error.WriteLine(ex);
            if (originalMoved && backupPath is not null && File.Exists(backupPath))
            {
                try
                {
                    RestoreBackup(targetPath, backupPath);
                    originalMoved = false;
                    Log("VERSAO_ANTERIOR_RESTAURADA");
                }
                catch (Exception restoreError)
                {
                    Log("FALHA_AO_RESTAURAR_BACKUP: " + restoreError);
                    Console.Error.WriteLine(restoreError);
                }
            }

            if (!updateLaunched && File.Exists(targetPath) && !IsProcessAlive(parentProcessId))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = targetPath,
                        WorkingDirectory = Path.GetDirectoryName(targetPath)!,
                        UseShellExecute = true
                    });
                    Log("VERSAO_ATUAL_REABERTA_APOS_FALHA");
                }
                catch (Exception launchError)
                {
                    Log("FALHA_AO_REABRIR_VERSAO_ATUAL: " + launchError);
                }
            }
            TryDelete(readyPath);
            return 1;
        }
    }

    private static string ReplaceFileWithBackup(string targetPath, string sourcePath, long expectedSize, string expectedSha256, ref bool originalMoved)
    {
        string stagingPath = targetPath + ".update";
        string backupPath = targetPath + ".previous";
        TryDelete(stagingPath);
        VerifyFile(sourcePath, expectedSize, expectedSha256);
        File.Copy(sourcePath, stagingPath, true);
        VerifyFile(stagingPath, expectedSize, expectedSha256);

        // Só remove um backup antigo depois de preparar e validar a nova cópia.
        // Se não for possível removê-lo, aborta sem confundir esse arquivo com o backup desta tentativa.
        if (File.Exists(backupPath)) File.Delete(backupPath);
        DateTime deadline = DateTime.UtcNow.AddSeconds(90);
        while (true)
        {
            try
            {
                File.Move(targetPath, backupPath);
                originalMoved = true;
                break;
            }
            catch (IOException) when (DateTime.UtcNow < deadline)
            {
                Thread.Sleep(500);
            }
            catch (UnauthorizedAccessException) when (DateTime.UtcNow < deadline)
            {
                Thread.Sleep(500);
            }
        }

        try
        {
            // staging e destino ficam na mesma pasta/volume para a troca por rename.
            File.Move(stagingPath, targetPath);
            VerifyFile(targetPath, expectedSize, expectedSha256);
            return backupPath;
        }
        catch
        {
            if (File.Exists(backupPath))
            {
                TryDelete(targetPath);
                File.Move(backupPath, targetPath);
                originalMoved = false;
            }
            throw;
        }
    }

    private static void RestoreBackup(string targetPath, string backupPath)
    {
        TryDelete(targetPath);
        File.Move(backupPath, targetPath);
    }

    private static void WaitForParentExit(int processId)
    {
        try
        {
            using Process parent = Process.GetProcessById(processId);
            if (!parent.WaitForExit(120000))
                throw new TimeoutException("O WeedLab não encerrou em até 120 segundos. A versão instalada foi mantida.");
        }
        catch (ArgumentException)
        {
            // O aplicativo já estava encerrado quando o auxiliar começou a aguardar.
        }
    }

    private static bool IsProcessAlive(int processId)
    {
        try
        {
            using Process process = Process.GetProcessById(processId);
            return !process.HasExited;
        }
        catch
        {
            return false;
        }
    }

    private static void VerifyFile(string filePath, long expectedSize, string expectedSha256)
    {
        var info = new FileInfo(filePath);
        if (!info.Exists) throw new FileNotFoundException("Arquivo não encontrado durante a verificação.", filePath);
        if (info.Length != expectedSize)
            throw new InvalidDataException("O tamanho de " + Path.GetFileName(filePath) + " não corresponde ao manifesto.");
        using FileStream stream = File.OpenRead(filePath);
        string actualHash = Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();
        if (!actualHash.Equals(expectedSha256, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("O SHA-256 de " + Path.GetFileName(filePath) + " não corresponde ao manifesto.");
    }

    private static bool IsSha256(string value) => value.Length == 64 && value.All(Uri.IsHexDigit);

    private static void TryDelete(string filePath)
    {
        try
        {
            if (File.Exists(filePath)) File.Delete(filePath);
        }
        catch (Exception ex)
        {
            Log("AVISO: não foi possível remover " + filePath + ": " + ex.Message);
        }
    }

    private static void Log(string message)
    {
        string line = "[" + DateTimeOffset.Now.ToString("O") + "] " + message + Environment.NewLine;
        try
        {
            if (!string.IsNullOrWhiteSpace(_logPath))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_logPath)!);
                File.AppendAllText(_logPath, line, new UTF8Encoding(false));
            }
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Falha ao gravar o log: " + ex.Message);
        }
    }

    private static int Fail(string message, Exception? exception)
    {
        Console.Error.WriteLine(exception is null ? message : message + Environment.NewLine + exception);
        return 2;
    }

    private static int SelfTest()
    {
        string temp = Path.Combine(Path.GetTempPath(), "WeedLabUpdaterSelfTest-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try
        {
            string target = Path.Combine(temp, "WeedLab.exe");
            string source = Path.Combine(temp, "candidate.bin");
            byte[] oldBytes = Encoding.UTF8.GetBytes("OLD_EXECUTABLE_FIXTURE");
            byte[] newBytes = Encoding.UTF8.GetBytes("NEW_EXECUTABLE_FIXTURE");
            File.WriteAllBytes(target, oldBytes);
            File.WriteAllBytes(source, newBytes);
            string hash = Convert.ToHexString(SHA256.HashData(newBytes)).ToLowerInvariant();

            bool originalMoved = false;
            string backup = ReplaceFileWithBackup(target, source, newBytes.Length, hash, ref originalMoved);
            if (!originalMoved) throw new InvalidOperationException("O autoteste não identificou a troca do executável original.");
            if (!File.ReadAllBytes(target).SequenceEqual(newBytes))
                throw new InvalidOperationException("O autoteste não conseguiu instalar o arquivo novo.");
            if (!File.ReadAllBytes(backup).SequenceEqual(oldBytes))
                throw new InvalidOperationException("O autoteste não preservou o backup anterior.");

            bool rejected = false;
            bool invalidHashMoved = false;
            try { ReplaceFileWithBackup(target, source, newBytes.Length, new string('0', 64), ref invalidHashMoved); }
            catch (InvalidDataException) { rejected = true; }
            if (!rejected || !File.ReadAllBytes(target).SequenceEqual(newBytes))
                throw new InvalidOperationException("O autoteste não rejeitou um pacote com hash inválido sem alterar o destino.");

            RestoreBackup(target, backup);
            if (!File.ReadAllBytes(target).SequenceEqual(oldBytes))
                throw new InvalidOperationException("O autoteste não conseguiu restaurar o backup.");

            Console.WriteLine("WEEDLAB_UPDATER_SELF_TEST_OK");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex);
            return 1;
        }
        finally
        {
            try { Directory.Delete(temp, true); } catch {}
        }
    }
}
