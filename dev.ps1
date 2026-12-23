param(
  [switch]$NoReload
)

$argsList = @("dev.mjs")
if ($NoReload) {
  $argsList += "--no-reload"
}

node @argsList
