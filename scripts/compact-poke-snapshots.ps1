param(
  [Parameter(Mandatory=$true)][string]$AccountId,
  [Parameter(Mandatory=$true)][string]$DatabaseId,
  [switch]$Apply,
  [ValidateRange(1,1000)][int]$MaxBatches=100
)
$ErrorActionPreference='Stop'
if($AccountId -notmatch '^[a-f0-9]{32}$' -or $DatabaseId -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid Cloudflare account or database ID'}
$authPath=Join-Path $env:APPDATA 'xdg.config/.wrangler/config/default.toml'
$auth=Get-Content -LiteralPath $authPath -Raw
$token=[regex]::Match($auth,'(?m)^oauth_token\s*=\s*"([^"]+)"').Groups[1].Value
if(-not $token){throw 'Run wrangler login first'}
$headers=@{Authorization=('Bearer '+$token)}
$queryUrl="https://api.cloudflare.com/client/v4/accounts/$AccountId/d1/database/$DatabaseId/query"
function Invoke-PokeQuery([string]$Sql){
  for($attempt=1;$attempt -le 3;$attempt++){
    try{
      $response=Invoke-RestMethod -Uri $queryUrl -Method Post -Headers $headers -ContentType 'application/json' -Body (@{sql=$Sql}|ConvertTo-Json) -TimeoutSec 30
      if(-not $response.success){throw 'Cloudflare query failed'}
      return $response.result[0]
    }catch{
      $status=[int]$_.Exception.Response.StatusCode
      if($attempt -eq 3 -or ($status -ge 400 -and $status -lt 500 -and $status -ne 429)){throw}
      Write-Warning 'Transient maintenance request failure; retrying safe compaction.'
      Start-Sleep -Seconds 1
    }
  }
}
$audit=Invoke-PokeQuery "SELECT COUNT(*) AS operations,COALESCE(SUM(length(CAST(next_state_json AS BLOB))-2),0) AS redundant_bytes FROM poke_arena_operations o WHERE status IN ('done','failed') AND next_state_json <> '{}' AND NOT EXISTS(SELECT 1 FROM poke_arena_profiles p WHERE p.member_id=o.member_id AND p.busy_operation_id=o.operation_id)"
$audit.results | ConvertTo-Json -Compress | Write-Output
if(-not $Apply){'Audit only. Use -Apply to compact finalized snapshots in batches of 50.';return}
$sql=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'sql/compact-poke-snapshots.sql') -Raw
$total=0
for($batch=1;$batch -le $MaxBatches;$batch++){
  $result=Invoke-PokeQuery $sql
  $changed=[int]$result.meta.changes
  $total+=$changed
  "Batch $batch : $changed compacted; total $total"
  if($changed -eq 0){'Compaction complete. Pending operations, profiles and receipts were retained.';return}
}
'Batch limit reached. Re-run to continue safely.'
