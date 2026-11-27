param(
    [string]$ReportDate = '2026-11-27',
    [string]$PythonPath,
    [string]$AgentModel
)
$ErrorActionPreference = 'Stop'

function Get-ProjectFile($Directory, $Pattern) {
    $files = @(Get-ChildItem -LiteralPath $Directory -Filter $Pattern -File)
    if ($files.Count -ne 1) {
        throw "Ожидается один файл по шаблону $Pattern в каталоге $Directory."
    }
    return $files[0].FullName
}

Push-Location -LiteralPath $PSScriptRoot
try {
    $dataset = Get-ProjectFile 'от заказчика' 'Датасет*.xlsx'
    $interviews = Get-ProjectFile 'от заказчика' '*.zip'
    $competitors = Get-ProjectFile 'от заказчика' 'Store*.xlsx'

    if (-not $PythonPath) {
        $bundled = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
        $PythonPath = if (Test-Path -LiteralPath $bundled) { $bundled } else { 'python' }
    }
    & $PythonPath -c 'import openpyxl'
    if ($LASTEXITCODE -ne 0) {
        throw 'Для выбранного Python установите зависимости из requirements.txt.'
    }

    Read-Host 'Скопируй токен в браузере, вернись сюда и нажми Enter' | Out-Null
    $env:YANDEX_METRIKA_TOKEN = ([string](Get-Clipboard -Raw)).Trim()
    if ($env:YANDEX_METRIKA_TOKEN.Length -le 1) {
        throw 'В буфере нет токена.'
    }

    $agentArguments = @()
    if ($AgentModel) {
        $agentArguments = @('--agent-model', $AgentModel)
    }
    & $PythonPath -X utf8 .\render_card.py $dataset --interviews $interviews --competitors $competitors --metrica-counter-id 114717156 --metrica-goal-id 703122374 --metrica-start $ReportDate --metrica-end $ReportDate @agentArguments
    if ($LASTEXITCODE -ne 0) {
        throw 'Карточка с живым отчётом не обновлена.'
    }
} finally {
    Remove-Item Env:YANDEX_METRIKA_TOKEN -ErrorAction SilentlyContinue
    Pop-Location
}
