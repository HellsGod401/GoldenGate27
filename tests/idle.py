import os,time,subprocess
from pathlib import Path
def stats():
 result={}
 for name in ['cinnamon','plank']:
  pid=subprocess.check_output(['pgrep','-x',name],text=True).splitlines()[0]
  f=Path('/proc')/pid
  stat=(f/'stat').read_text().split()
  rss=next(l for l in (f/'status').read_text().splitlines() if l.startswith('VmRSS:'))
  result[name]=(pid,int(stat[13])+int(stat[14]),int(rss.split()[1])/1024)
 return result
start=stats();t=time.monotonic();time.sleep(6);end=stats();seconds=time.monotonic()-t
for name,(pid,ticks,mem) in end.items():
 assert pid==start[name][0]
 cpu=(ticks-start[name][1])/os.sysconf('SC_CLK_TCK')/seconds*100
 print(f'{name} {seconds:.1f} s, CPU {cpu:.1f}% of one logical CPU, RSS {mem:.1f} MiB')
