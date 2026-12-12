import sys,re
row=None; rows={}
for l in open(sys.argv[1]):
    l=l.rstrip("\n")
    if l and not l.startswith(" ") and not l.startswith("##"): row=l; rows[row]={"e":"","t":{}}
    elif l.strip().startswith("expected") and row: rows[row]["e"]=l.strip()[9:]
    elif row:
        p=l.split(); m=re.match(r"\s+(\S+)\s+(ok|WRONG|n/a|\(no answer\))\s*(.*)",l)
        if m: rows[row]["t"].setdefault(m[1],[]).append((m[2],m[3]))
tot={}
for r,d in rows.items():
    bad=False; out=[]
    for t,v in d["t"].items():
        tot.setdefault(t,[0,0]); tot[t][0]+=1
        w=[x for x in v if x[0]=="WRONG"]
        if w: tot[t][1]+=1; bad=True
        out.append(f"{t}: "+("ok" if not w else " ; ".join(x[1] for x in w)))
    if bad: print(r,"=>",d["e"],"||"," || ".join(out))
print(tot)
