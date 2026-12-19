param(
  [string]$ApiUrl = "http://127.0.0.1:3000/api/backups",
  [string]$TargetDir = ""
)

$ErrorActionPreference = "Stop"
$body = if ($TargetDir) { @{ targetDir = $TargetDir } | ConvertTo-Json } else { "{}" }
Write-Host "در حال درخواست پشتیبان‌گیری از سامانه..."
$res = Invoke-RestMethod -Method Post -Uri $ApiUrl -ContentType "application/json" -Body $body
if ($res.success) {
  Write-Host "پشتیبان‌گیری با موفقیت انجام شد:" $res.data.filePath
} else {
  Write-Error ("خطا در پشتیبان‌گیری: " + $res.error.message)
}
