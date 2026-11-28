$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$archivePath = Join-Path (Split-Path $projectRoot -Parent) 'Infini-Golf-Private-MVP.zip'
$temporaryArchive = $archivePath + '.building'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Open($temporaryArchive, [IO.FileMode]::Create)
$zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
$count = 0
try {
    # rg prunes excluded trees, including local player data and supplied reference material.
    $files = & rg --files --hidden --no-ignore $projectRoot -g '!**/node_modules/**' -g '!**/.git/**' -g '!**/.vercel/**' -g '!**/data/**' -g '!**/test-results*/**' -g '!**/playwright-report/**' -g '!**/Create_Golf_Astra_Max_Package/**' -g '!.env' -g '!*.log' -g '!*.sqlite*'
    foreach ($file in $files) {
        # Windows PowerShell 5.1 lacks Path.GetRelativePath. Verify the prefix before slicing.
        $fullFile = [IO.Path]::GetFullPath($file)
        $rootPrefix = $projectRoot + [IO.Path]::DirectorySeparatorChar
        if (-not $fullFile.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw "File outside package root: $fullFile" }
        $relative = $fullFile.Substring($rootPrefix.Length).Replace('\', '/')
        if ($relative -match '(^|/)(node_modules|\.git|\.vercel|data|test-results[^/]*|playwright-report|Create_Golf_Astra_Max_Package)/|\.sqlite[^/]*$' -or $relative.EndsWith('.log')) { continue }
        if ($relative -match '(^|/)\.env(?:\..*)?$' -and $relative -ne '.env.example') { continue }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $relative, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        $count++
    }
} finally { $zip.Dispose(); $stream.Dispose() }
Move-Item -LiteralPath $temporaryArchive -Destination $archivePath -Force
Get-Item -LiteralPath $archivePath | Select-Object FullName, Length
Write-Output "Packaged $count files."
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
