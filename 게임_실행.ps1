$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
# 저장 기록은 주소마다 따로 남는다. 주소를 바꾸면 하던 이야기가 보이지 않으니 localhost를 그대로 쓴다.
$gameUrl = "http://localhost:3000"

function Test-GameReady {
    try {
        $response = Invoke-WebRequest -Uri $gameUrl -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200 -and $response.Content.Contains("한국학 인사팀의 이상한 모험")
    }
    catch {
        return $false
    }
}

if (-not (Test-GameReady)) {
    $npm = Get-Command npm.cmd -ErrorAction Stop

    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot "node_modules\vinext"))) {
        throw "게임에 필요한 패키지가 없습니다. 이 폴더에서 npm ci 를 한 번 실행한 뒤 다시 열어 주세요: $projectRoot"
    }

    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot "dist\server\index.js"))) {
        Write-Host "처음 여는 것이라 게임을 준비하고 있습니다. 1분쯤 걸립니다."
        $build = Start-Process -FilePath $npm.Source -ArgumentList @("run", "build") -WorkingDirectory $projectRoot -NoNewWindow -Wait -PassThru
        if ($build.ExitCode -ne 0) {
            throw "게임을 준비하지 못했습니다. 위에 나온 오류를 확인해 주세요."
        }
    }

    # 같은 와이파이의 다른 기기에 열리지 않게 이 PC 안에서만 받는다.
    Start-Process -FilePath $npm.Source -ArgumentList @("run", "start", "--", "-H", "127.0.0.1") -WorkingDirectory $projectRoot -WindowStyle Hidden

    $ready = $false
    for ($attempt = 0; $attempt -lt 80; $attempt++) {
        Start-Sleep -Milliseconds 250
        if (Test-GameReady) {
            $ready = $true
            break
        }
    }

    if (-not $ready) {
        throw "게임 서버가 20초 안에 시작되지 않았습니다."
    }
}

Start-Process $gameUrl
