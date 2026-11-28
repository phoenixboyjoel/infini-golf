$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$portalRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'dist/portal'))
$archivePath = Join-Path (Split-Path $projectRoot -Parent) 'Infini-Golf-Portal-Practice.zip'
$temporaryArchive = $archivePath + '.building'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Open($temporaryArchive, [IO.FileMode]::Create)
$archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
$entries = @()
$totalBytes = 0L
try {
    $files = & rg --files $portalRoot
    foreach ($file in $files) {
        $fullFile = [IO.Path]::GetFullPath($file)
        $rootPrefix = $portalRoot + [IO.Path]::DirectorySeparatorChar
        if (-not $fullFile.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'File outside standalone output.' }
        $relative = $fullFile.Substring($rootPrefix.Length).Replace('\', '/')
        if ($relative -notmatch '^(index\.html|THIRD_PARTY_NOTICES\.txt|assets/[^/]+\.(js|css|woff2?))$') { throw "Unexpected standalone file: $relative" }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file, $relative, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        $byteLength = (Get-Item -LiteralPath $file).Length
        $totalBytes += $byteLength
        $entries += [ordered]@{path=$relative;bytes=$byteLength;sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()}
    }
} finally { $archive.Dispose(); $stream.Dispose() }
Move-Item -LiteralPath $temporaryArchive -Destination $archivePath -Force
$manifest = [ordered]@{createdAt=[DateTime]::UtcNow.ToString('o');artifact='Infini-Golf-Portal-Practice.zip';status='Development candidate; not submitted or approved by a publisher.';fileCount=$entries.Count;compressedBytes=(Get-Item -LiteralPath $archivePath).Length;uncompressedBytes=$totalBytes;sha256=(Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant();files=$entries}
$manifestPath = Join-Path $projectRoot 'docs/evidence/portal-package-manifest.json'
[IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 6), [Text.UTF8Encoding]::new($false))
[pscustomobject]$manifest | Select-Object artifact,fileCount,compressedBytes,uncompressedBytes,sha256
