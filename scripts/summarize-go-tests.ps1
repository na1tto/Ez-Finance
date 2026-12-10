#requires -Version 7.2
param([Parameter(Mandatory)][string]$JUnit)
$ErrorActionPreference = 'Stop'

$summary = @('## Testes Go', '')
if (Test-Path -LiteralPath $JUnit -PathType Leaf) {
    $report = [xml](Get-Content -LiteralPath $JUnit -Raw)
    $summary += '| Pacote | Testes | Falhas | Erros | Ignorados |', '| --- | ---: | ---: | ---: | ---: |'
    foreach ($suite in $report.testsuites.testsuite) {
        $skipped = @($suite.testcase | Where-Object { $null -ne $_.skipped }).Count
        $summary += "| $($suite.name) | $([int]$suite.tests) | $([int]$suite.failures) | $([int]$suite.errors) | $skipped |"
    }
} else {
    $summary += 'O relatório JUnit não foi gerado. Veja o resultado do passo `make ci-go`.'
}
Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $summary
