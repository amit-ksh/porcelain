# Dev: GPU use by process and engine.
$s = (Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 2).CounterSamples | Where-Object CookedValue -gt 1
$s | Group-Object { ($_.InstanceName -replace '.*pid_(\d+)_.*engtype_(.*)', '$1 $2') } | ForEach-Object { $p, $e = $_.Name -split ' ', 2; [pscustomobject]@{ Process = (Get-Process -Id $p -EA 0).ProcessName; Id = $p; Engine = $e; Percent = [math]::Round(($_.Group | Measure-Object CookedValue -Sum).Sum, 1) } } | Sort-Object Percent -Descending | Format-Table -AutoSize
