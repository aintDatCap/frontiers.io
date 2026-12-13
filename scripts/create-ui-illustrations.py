#!/usr/bin/env python3
"""Original, hand-authored 2D illustrations. No model or raster inputs."""
from pathlib import Path
import json
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1] / 'public/assets/ui'
manifest = []
DARK='#283331'; OLIVE='#7e8964'; LIGHT='#b7bf91'; SHADE='#4e5e4d'
STEEL='#80959b'; SILVER='#c2d0cb'; BLUE='#526c79'; WOOD='#a57b4e'; GOLD='#c9ac70'
INK='#263633'; RUBBER='#394341'; CLOTH='#b8aa87'
def path(d,fill,stroke=INK,sw=1.6):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"/>'
def line(d,stroke=SILVER,sw=1.7): return path(d,'none',stroke,sw)
def rect(x,y,w,h,fill,rx=1,stroke=INK,sw=1.5):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
def ellipse(x,y,rx,ry,fill,stroke=INK,sw=1.5):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
def group(body,transform): return f'<g transform="{transform}">{body}</g>'
def grad(name,top,bottom): return f'<linearGradient id="{name}" x2="0" y2="1"><stop stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>'
def write(kind,id,w,h,body,description):
    dest=ROOT/kind/(id+'.svg'); dest.parent.mkdir(parents=True,exist_ok=True)
    defs=grad('olive',LIGHT,SHADE)+grad('steel',SILVER,BLUE)+grad('wood','#d4ad72','#805b3d')+grad('cloth','#d2c49a','#887b59')+grad('rubber','#67716a','#303b3b')+grad('brass','#f1d594','#a77c43')
    dest.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><title>{escape(description)}</title><defs>{defs}</defs>{body}</svg>\n')
    manifest.append(dict(id=id,kind=kind,path='/assets/ui/'+kind+'/'+id+'.svg',width=w,height=h,origin='Original LLM-authored 2D vector artwork',tool='Python SVG authoring; no external source or 3D inputs',recipe='Painted Military Miniatures 2D v1',license='Original project artwork; same terms as project',description=description, variant='family or semantic illustration', fallback='explicit missing-art marker'))
def rock(x,y,s,c):
    return group(path('M0 17 7 3 19 0 30 9 28 24 13 29 1 24Z',c)+path('M7 3 19 0 30 9 14 12Z','#929b8d',INK,1)+path('M14 12 30 9 28 24 13 29Z','#394646',INK,1),f'translate({x} {y}) scale({s})')
def ingot(x,y,s,color,top):
    return group(path('M0 12 7 2 44 2 51 12 44 22 0 22Z',color)+path('M0 12 7 2 44 2 51 12Z',top)+path('M44 22 51 12 44 2 38 12Z','#475b5c'),f'translate({x} {y}) scale({s})')
def drum(x,y,s,color):
    return group(path('M4 13 Q24 4 44 13 L44 56 Q24 66 4 56Z',color)+ellipse(24,13,20,7,'url(#steel)')+ellipse(33,12,4,2,DARK)+path('M4 24 Q24 33 44 24 L44 29 Q24 38 4 29Z',SILVER)+path('M4 45 Q24 54 44 45 L44 50 Q24 59 4 50Z',SILVER)+line('M10 17 V55','#b4bdb0',2),f'translate({x} {y}) scale({s})')
def crate(x=0,y=0,s=1):
    return group(path('M5 18 42 5 61 19 24 34Z','#d4b37b')+path('M5 18 24 34 24 59 5 44Z','#806243')+path('M24 34 61 19 61 44 24 59Z','url(#wood)')+line('M11 22V47 M19 29V53 M31 32V56 M54 22V47', '#5a4b39',4)+line('M26 42 59 28 M26 51 59 37','#e0bf8a',1.7),f'translate({x} {y}) scale({s})')
def wheel(x,y,r=8): return ellipse(x,y,r,r,'url(#rubber)')+ellipse(x,y,r*.54,r*.54,STEEL)+ellipse(x,y,r*.2,r*.2,DARK)
def helmet():
    return path('M7 39 Q8 12 29 9 Q50 8 56 34 L62 39 Q63 44 53 46 L13 48 Q3 46 7 39Z','url(#olive)')+path('M9 35 Q30 43 57 34 L62 39 Q60 44 52 45 L13 47 Q6 45 9 35Z',SHADE)+line('M14 27Q21 13 35 15',LIGHT,3)+line('M23 47Q35 65 47 45',WOOD,3)
resources={
 'coal':rock(7,25,1.05,'#59615a')+rock(30,9,1.0,'#4e5956')+rock(29,34,.88,'#68716b'),
 'metal':ingot(7,27,1.0,'#6b7b7f','#c4cfcc')+ingot(4,39,1.0,'#566b70','#9eb1b5')+ingot(12,13,.95,'#7c9094','#d4dcce'),
 'aluminum':group(path('M3 19 48 7 59 15 13 28Z','#dbe7db')+path('M13 28 59 15 59 22 13 35Z','#849ba2')+path('M3 19 13 28 13 35 3 26Z','#9fb4b7')+path('M4 35 49 23 60 31 14 44Z','#c6d9d7')+path('M14 44 60 31 60 38 14 51Z','#82989f')+path('M4 35 14 44 14 51 4 42Z','#a0b7bc'),'translate(0 3)'),
 'copper':ingot(8,33,1.0,'#b77950','#e4ac73')+ingot(4,19,1.0,'#a36b4c','#d99c67')+ingot(12,6,.9,'#b8764e','#f0b77d'),
 'rares':path('M7 42 17 12 29 7 37 26 26 56 14 59Z','#788f90')+path('M17 12 29 7 24 34 7 42Z','#c0d3c7')+path('M26 56 24 34 37 26Z','#445f68')+path('M30 46 41 19 54 15 60 37 47 57Z','#a0b0a1')+path('M41 19 54 15 49 39 30 46Z','#d4ddc3')+path('M49 39 60 37 47 57Z','#536d72'),
 'oil':drum(8,0,1.17,'#485a55')+path('M27 29 Q17 42 27 47 Q38 43 27 29Z','#e7c486'),
 'fuel':path('M12 19 25 19 25 11 43 11 43 19 50 19 57 26 57 56 10 56 6 50 6 24Z','url(#olive)')+rect(30,15,9,5,DARK,1)+rect(46,8,11,8,GOLD,1)+path('M12 27 51 27 51 50 12 50Z',OLIVE)+line('M18 29 45 48 M45 29 18 48',SHADE,5)+line('M11 24H49',LIGHT,2.4),
 'rubber':ellipse(33,41,26,17,'url(#rubber)')+ellipse(33,38,12,7,DARK)+ellipse(31,25,26,17,'url(#rubber)')+ellipse(31,25,12,8,DARK)+line('M8 19 14 22 M12 13 18 16 M47 12 44 17 M52 18 47 23 M48 34 44 30 M17 35 19 30', '#9ca69a',2.8),
 'supplies':crate(),
 'money':''.join(ellipse(x, y-i*3,11,5,'url(#brass)') for x,y,n in [(19,52,5),(43,49,7),(33,33,5)] for i in range(n)),
 'manpower':helmet(),
 'energy':rect(7,19,49,33,'url(#steel)',5)+rect(12,25,25,21,DARK,3)+''.join(rect(15+i*5,28,2.5,15,SILVER,0,INK,.5) for i in range(4))+path('M44 8 34 29 44 29 37 52 57 25 47 25 54 8Z','#f0c77b','#6d583b',1.8)+rect(12,52,10,5,SHADE)+rect(43,52,10,5,SHADE)
}
for id,body in resources.items(): write('resources',id,64,64,body,id.replace('_',' '))
# All equipment is drawn directly in profile or plan view. Distinct category canvas proportions.
def rifle():
    return path('M5 27 17 23 36 23 43 18 58 18 61 23 86 23 86 28 55 28 49 36 42 36 39 29 24 29 11 39 5 39Z','url(#wood)')+path('M36 17 62 17 62 21 107 21 107 26 57 26 52 31 38 30Z','url(#steel)')+rect(101,16,5,6,DARK)+line('M38 31Q43 42 50 31',INK,2.5)+rect(53,12,4,5,STEEL)+line('M8 31 21 25','#e1b77d',2)
def support():
    return group(crate(), 'translate(0 1) scale(.8)')+path('M43 19 65 12 92 19 70 27Z','url(#olive)')+path('M43 19 70 27 70 48 43 41Z',SHADE)+path('M70 27 92 19 92 40 70 48Z','url(#olive)')+rect(62,10,13,5,WOOD)+path('M74 32 78 30 78 35 83 33 83 37 78 39 78 44 74 45 74 40 70 42 70 38 74 36Z','#e8d9b7','none')
def tank(kind):
    wide=kind=='heavy_armor'; small=kind=='light_armor'; td=kind=='tank_destroyer'
    body=path('M14 38 Q7 40 7 47 Q8 55 17 55 H91 Q102 54 104 46 L97 38Z','url(#rubber)',INK,2)
    for x in range(19,96,13): body+=wheel(x,47,7 if wide else 6)
    body+=path('M8 38 16 28 89 28 103 38 97 42 12 42Z','url(#olive)',INK,2)+line('M17 30H87',LIGHT,2.5)
    if td: body+=path('M22 28 29 13 65 11 83 28Z','url(#olive)',INK,2)+rect(62,16,49,6,'url(#steel)',1)
    else:
        body+=path(('M31 28 36 12 64 12 75 28Z' if small else 'M23 28 28 10 67 8 85 28Z' if wide else 'M30 28 36 11 69 11 82 28Z'),'url(#olive)',INK,2)
        body+=rect(66 if small else 70,16 if small else 14,35 if small else 43,5 if small else 7,'url(#steel)',1)+rect(98 if small else 106,13 if wide else 15,8,8,STEEL,1)
        body+=rect(43,7,13,5,SHADE,1)+line('M38 13 61 13',LIGHT,2)
    body+=rect(18,30,9,5,WOOD,1)+line('M9 42H99', '#a8ac90',1.6)
    if wide: body+=path('M13 36H99L95 45H16Z',SHADE)+line('M19 38H92',LIGHT,1.2)
    return body
def truck(half=False,rocket=False):
    body=path('M7 36 105 36 108 43 7 43Z',SHADE)
    if half:
        body+=path('M8 35 11 18 55 15 68 35Z','url(#olive)')+path('M9 42 Q9 34 18 34H58Q67 36 67 44Q67 53 58 54H18Q9 53 9 42Z','url(#rubber)')
        for x in (20,32,44,56): body+=wheel(x,44,6)
    else:
        body+=path('M9 17Q35 10 65 17V36H9Z','url(#cloth)')+line('M15 20V35 M34 17V35 M53 19V35','#756f56',2)+wheel(27,44,10)
    body+=path('M68 14H83L92 28H104L109 36V43H69Z','url(#olive)')+path('M72 18H81L87 29H72Z','#adc3c4')+rect(100,31,9,7,'url(#steel)',1)+wheel(91,44,10)+line('M70 32V40 M11 37H64',LIGHT,2)
    if rocket:
        body=path('M7 36H105V43H7Z',SHADE)+wheel(26,44,10)+wheel(91,44,10)+path('M68 17H84L94 31H108V40H68Z','url(#olive)')+path('M72 21H81L87 30H72Z',SILVER)+path('M20 33 43 20 62 33Z',SHADE)+group(''.join(rect(4,9+i*6,59,5,'url(#steel)',1) for i in range(4)),'rotate(-24 35 25)')
    return body
def gun(kind):
    body=path('M44 31 11 50 8 46 34 29Z',SHADE)+path('M45 31 74 49 69 52 39 37Z',SHADE)+wheel(39,42,13)+wheel(62,42,13)
    if kind=='anti_air':
        body+=path('M36 35 40 21 61 21 66 35Z','url(#steel)')+group(rect(45,24,64,5,'url(#steel)',1)+rect(45,32,64,5,'url(#steel)',1),'rotate(-52 48 31)')+path('M25 51H76L83 55H18Z',SHADE)
    elif kind=='anti_tank':
        body+=path('M32 13 55 13 65 32 28 32Z','url(#olive)')+rect(45,21,65,6,'url(#steel)',1)+rect(102,18,10,12,STEEL,1)
    else:
        body+=path('M26 24 44 16 62 26 62 34 26 34Z','url(#olive)')+group(rect(40,22,69,9,'url(#steel)',1)+rect(99,20,11,13,STEEL,1),'rotate(-18 44 29)')
    return body
def aircraft(kind):
    # Nose right. Main wings are broad, attached to the fuselage; engines sit on wings.
    wing={
       'fighter':'M48 34 31 11 43 7 61 10 76 35 76 45 61 70 43 73 31 69 48 46Z',
       'cas':'M46 34 28 15 34 7 56 13 76 34 76 46 56 67 34 73 28 65 46 46Z',
       'tactical_bomber':'M46 33 33 8 50 6 72 12 77 34 77 46 72 68 50 74 33 72 46 47Z',
       'strategic_bomber':'M44 34 26 5 49 4 77 9 83 34 83 46 77 71 49 76 26 75 44 46Z',
       'naval_bomber':'M46 34 30 9 50 5 74 13 79 34 79 46 74 67 50 75 30 71 46 46Z',
       'transport_plane':'M42 34 34 8 64 6 76 13 76 34 76 46 76 67 64 74 34 72 42 46Z',
    }[kind]
    big=kind not in ('fighter','cas')
    color='url(#steel)' if kind=='transport_plane' else 'url(#olive)'
    b=path(wing,color,INK,2)+path('M12 37 9 24 20 24 32 35 37 37 37 43 32 45 20 56 9 56 12 43Z',color,INK,2)
    b+=path('M8 40 22 35 43 34 85 32 Q106 32 112 40Q106 48 85 48L43 46 22 45Z' if big else 'M8 40 23 36 42 35 85 34Q104 34 111 40Q104 46 85 46L42 45 23 44Z',color,INK,2)
    b+=path('M79 35H91L97 40 91 45H79L72 40Z','#426171',INK,1.3)+line('M35 39H63 M100 38H107',LIGHT,2)
    if big:
        for y in (22,58) if kind!='strategic_bomber' else (13,27,53,67):
            b+=rect(56,y-4.5,23,9,color,4)+line(f'M80 {y-7}V{y+7}',DARK,2.4)
    else: b+=line('M112 30V50',DARK,3)
    if kind=='cas': b+=ellipse(68,23,4,5,WOOD)+ellipse(68,57,4,5,WOOD)
    if kind=='naval_bomber': b+=path('M24 37H63L70 40 63 43H24L19 40Z','#d4c197',INK,1.3)
    if kind=='transport_plane': b+=line('M47 36H68 M47 44H68','#d9caa4',2.4)
    return b
def ship(kind):
    hull=path('M7 36 114 36 126 29 120 47 111 53 20 53 9 46Z','url(#steel)',INK,2)+path('M12 47 120 47 111 53 20 53Z','#955d4c',INK,1.1)+line('M9 37H114',SILVER,2)
    if kind=='submarine':
        return path('M5 39Q19 27 48 29H98Q118 31 127 40Q116 52 96 53H35Q14 52 5 39Z','url(#steel)',INK,2)+path('M52 29 53 16 73 16 79 29Z','url(#steel)')+line('M64 16V7H74 M70 16V10H77',DARK,3)+path('M12 40 31 35 33 45 15 47Z',BLUE)+line('M30 34H104',SILVER,2)
    if kind=='carrier':
        return hull+path('M6 27 120 27 127 32 118 38 11 38Z','#b5b39a',INK,2)+line('M16 31H116','#e7debc',2)+rect(72,10,22,17,'url(#steel)',1)+rect(80,5,7,10,BLUE,1)+line('M83 5V2',DARK,2)+rect(74,14,17,5,DARK)+path('M31 24 42 18 47 22 58 20 58 25 40 26Z',OLIVE)
    if kind=='transport_ship':
        return hull+rect(19,23,84,13,'url(#steel)',2)+rect(29,13,44,10,'url(#steel)',1)+rect(75,9,10,14,BLUE)+rect(75,9,10,4,DARK)+line('M34 17H69 M35 26H96',DARK,2.5)+ellipse(44,23,7,3,WOOD)+ellipse(57,23,7,3,WOOD)+line('M25 35V11 M100 35V15',SILVER,2.5)
    if kind=='convoy':
        return hull+rect(25,21,19,15,'url(#wood)',1)+rect(47,24,19,12,'url(#wood)',1)+rect(74,18,20,18,'url(#steel)',1)+rect(80,6,9,13,WOOD)+line('M24 35V9L44 25 M101 35V12L90 27',SILVER,2.5)+rect(76,20,16,5,DARK)
    b=hull+rect(47,24,43,12,'url(#steel)',1)+rect(56,15,20,9,'url(#steel)',1)+rect(61,9,9,7,BLUE)+line('M65 9V3 M57 7H73',DARK,2)
    b+=rect(79,12,9,14,BLUE)+rect(79,12,9,4,DARK)
    if kind in ('cruiser','light_cruiser','heavy_cruiser','battleship'): b+=rect(94,16,8,20,BLUE)+rect(94,16,8,4,DARK)
    if kind=='light_cruiser': b+=rect(40,23,11,13,BLUE)+line('M46 23V12',DARK,2)
    if kind=='heavy_cruiser': b+=rect(36,15,14,21,'url(#steel)')+rect(41,8,7,9,BLUE)
    turrets=[(20,29),(98,29)] if kind=='destroyer' else [(15,26),(35,30),(101,28)] if kind in ('cruiser','light_cruiser') else [(12,24),(30,17),(91,26),(105,19)] if kind=='battleship' else [(13,24),(31,19),(100,26)]
    for x,y in turrets:
        b+=path(f'M{x} 36 {x} {y+4} {x+14} {y} {x+20} 36Z','url(#steel)')
        length=16 if kind=='battleship' else 13
        b+=rect(x+9,y+3,length,3,STEEL,0)
        if kind in ('heavy_cruiser','battleship'): b+=rect(x+9,y+7,length,2.5,STEEL,0)
    return b
def infantry(kind):
    c=OLIVE if kind!='marine' else BLUE
    b=path('M22 37 24 57 19 89 30 89 36 65 40 89 51 89 48 57 50 37Z','url(#olive)')+path('M23 38 16 60 23 65 32 48 46 47 56 61 62 56 49 35Z',c)+rect(23,31,26,31,'url(#cloth)',4)+path('M21 21Q19 8 35 7Q49 8 50 22L20 24Z','url(#olive)')+path('M25 22H46V34Q35 40 25 31Z','#c5a17b')+rect(21,51,31,7,WOOD)+rect(22,56,11,11,SHADE)+rect(41,56,9,10,SHADE)+rect(17,86,17,6,DARK)+rect(38,86,18,6,DARK)+group(rifle(),'translate(11 49) rotate(-23) scale(.54)')
    if kind=='mountain': b=path('M10 34 23 19 32 32 45 16 56 34Z','url(#steel)')+b
    if kind=='paratrooper': b=path('M5 16Q38 -5 69 16L60 23 15 23Z','url(#cloth)')+line('M8 18 30 39 M67 18 46 39',SILVER,2)+b
    if kind=='engineer': b+=path('M52 27 65 16 70 20 58 31 55 45 49 44Z','url(#steel)')
    if kind=='garrison': b+=rect(8,55,14,21,'url(#wood)',1)
    if kind=='militia': b=b.replace('url(#olive)','url(#cloth)')
    if kind=='hq': b+=rect(52,30,20,25,'url(#wood)',1)+line('M67 30V8',SILVER,2)
    return b
equipment={}
def equip(id,w,h,body,desc): equipment[id]=(w,h,body,desc)
equip('rifle',120,56,rifle(),'Infantry rifle')
equip('support',102,60,support(),'Support kit and field supplies')
for id in ['light_armor','armor','heavy_armor','tank_destroyer']: equip(id,120,64,tank(id),id.replace('_',' '))
for id in ['truck','mechanized','rocket_artillery']: equip(id,120,64,truck(id=='mechanized',id=='rocket_artillery'),id.replace('_',' '))
for id in ['artillery','anti_tank','anti_air']: equip(id,104 if id=='anti_air' else 120,96 if id=='anti_air' else 64,gun(id),id.replace('_',' '))
for id in ['fighter','cas','tactical_bomber','strategic_bomber','naval_bomber','transport_plane']: equip(id,120,80,aircraft(id),id.replace('_',' '))
for id in ['destroyer','cruiser','light_cruiser','heavy_cruiser','battleship','carrier','submarine','transport_ship','convoy']: equip(id,136,62,ship(id),id.replace('_',' '))
for id in ['infantry','militia','mountain','marine','paratrooper','engineer','garrison','hq']: equip(id,80,100,infantry(id),id)
equip('cavalry',112,92,path('M12 49Q8 38 18 34L29 37Q41 29 60 35L75 42Q81 28 89 20L98 20 103 34 96 40 88 39 85 54 80 66 83 83 75 83 69 67 72 57 43 57 33 71 32 83 24 83 24 69 28 56Q16 57 12 49Z','url(#wood)')+path('M76 42Q77 29 89 20L85 31 89 42 84 54Z','#634d39')+path('M9 42Q4 57 15 66L19 62 12 50Z',SHADE)+path('M35 34 39 21 55 21 62 39 57 54 49 55 45 40Z','url(#olive)')+ellipse(48,15,9,9,'url(#olive)')+path('M43 40 55 41 61 63 54 66 46 51Z',CLOTH)+line('M57 32 91 35',CLOTH,2),'Mounted cavalry')
for id,(w,h,body,desc) in equipment.items(): write('equipment',id,w,h,body,desc)

def factory():
    return path('M7 29 24 16 24 29 42 17 42 29 59 20 59 57H7Z','url(#wood)')+path('M45 25 46 8 55 8 57 25Z','url(#steel)')+rect(45,5,12,5,STEEL)+''.join(rect(x,38,10,12,BLUE,1) for x in (11,27,43))+line('M8 30 24 19 M25 30 42 20 M43 30 58 22','#e1bf89',2)
def science():
    return path('M19 8H34V13H31V29L45 51Q46 57 39 58H11Q4 57 8 51L22 29V13H19Z','#b6d2c8',INK,2)+path('M15 42H37L44 53Q44 55 38 55H12Q8 55 11 51Z','#699c91')+line('M23 15V31L13 48','#e4ede0',2)+path('M43 25H55V30H53V50Q52 58 46 58Q41 57 41 50V30H43Z','url(#steel)')+path('M43 43H51V50Q51 56 47 56Q43 56 43 50Z',GOLD)
def government():
    return path('M5 22 32 7 59 22Z','url(#steel)')+rect(7,24,50,5,SILVER)+rect(8,51,48,5,STEEL)+rect(5,56,54,4,'url(#steel)')+''.join(rect(x,29,7,22,'url(#steel)') for x in (12,23,34,45))+line('M11 22 32 11 53 22',SILVER,2)
def map_art():
    return path('M5 14 23 7 43 14 59 7 59 49 43 57 23 49 5 57Z','url(#cloth)')+path('M5 14 23 7 23 49 5 57Z','#d4c398')+path('M43 14 59 7 59 49 43 57Z','#d4c398')+path('M12 19 20 15 34 21 41 18 53 21 47 34 34 34 26 43 15 40Z','#81936f','none')+line('M15 30 25 25 35 33 49 26','#a96350',2.4)+ellipse(35,33,3,3,GOLD)
def ledger():
    return path('M9 10 54 6 59 51 15 59 8 52Z','url(#olive)')+path('M15 15 51 11 55 48 18 55Z','#e4d4ad')+path('M9 10 16 15 20 55 15 59 8 52Z',SHADE)+line('M23 24 46 21 M24 31 47 28 M25 38 48 35 M26 45 42 43','#807559',2)
def diplomacy():
    return path('M6 17 58 17 58 50 6 50Z','url(#cloth)')+path('M6 17 32 37 58 17Z','#e2d3ab')+line('M6 50 23 32 M58 50 41 32','#8b7958',2)+ellipse(32,38,9,9,'#a75d49')+ellipse(32,38,5,5,'#c67e63', '#763f33')
def production():
    return group(tank('armor'),'translate(0 10) scale(.53)')+path('M5 8H59V17H5Z','url(#steel)')+rect(10,16,6,9,STEEL)+rect(48,16,6,9,STEEL)+path('M27 16H37V29L32 35 27 29Z','url(#steel)')+line('M7 10H57',SILVER,2)
def radio():
    return rect(7,16,50,40,'url(#olive)',4)+rect(12,21,24,28,DARK,2)+''.join(line(f'M15 {y}H33',STEEL,2) for y in (26,31,36,41))+ellipse(46,27,6,6,GOLD)+ellipse(46,42,6,6,STEEL)+line('M48 16 57 5',SILVER,3)+rect(22,9,17,7,STEEL,2)
def refinery():
    return rect(7,39,50,19,'url(#steel)',2)+rect(10,19,15,32,'url(#steel)',4)+ellipse(17.5,19,7.5,3,SILVER)+rect(38,7,10,44,'url(#steel)',2)+rect(36,12,14,4,STEEL)+rect(36,25,14,4,STEEL)+line('M25 29H33V16H38 M25 44H38',GOLD,4)+rect(8,53,49,5,SHADE)
def crane():
    return path('M8 56H58V61H8Z',STEEL)+rect(18,9,7,47,GOLD)+path('M8 10H57V17H8Z','url(#brass)')+line('M22 18 38 10 M22 23 13 32 22 41 13 50',SHADE,2)+line('M50 17V40Q50 46 44 43',SILVER,3)+rect(36,47,24,9,'url(#wood)')
def warehouse():
    return path('M5 25 32 7 59 25V57H5Z','url(#steel)')+path('M5 25 32 7 59 25H5Z',OLIVE)+rect(15,30,34,27,DARK,1)+group(crate(),'translate(20 30) scale(.43)')+line('M7 27H57',SILVER,2)
def hydro():
    return path('M6 18 18 12 27 16 36 10 58 16V52H6Z','#798f89')+path('M14 21H52V52H14Z','url(#steel)')+''.join(path(f'M{x} 28H{x+7}V50H{x}Z',BLUE) for x in (18,29,40))+path('M5 48Q13 42 22 49T39 49T59 48V59H5Z','#6ca8b5')+line('M5 53Q13 47 22 54T39 54T59 53',SILVER,2)
def mine():
    return path('M5 52 13 30 27 15 43 22 58 52Z','#7e8e7c')+path('M19 53V39Q19 27 32 27Q45 27 45 39V53Z',DARK)+line('M16 53V38Q16 24 32 24Q48 24 48 38V53',WOOD,5)+path('M7 53H58V58H7Z',STEEL)+rock(37,34,.5,'#5d6a64')
def tools():
    return path('M9 51 34 27 28 16 34 8 42 20 51 17 53 7 59 16 57 28 45 35 20 59Z','url(#steel)')+path('M9 17 15 9 23 13 30 22 25 29 46 51 41 57 18 34 10 30Z','url(#wood)')+line('M15 51 33 33',SILVER,2)
def armament():
    return group(rifle(),'translate(2 5) scale(.54)')+group(crate(),'translate(5 26) scale(.69)')
def aircraft_works():
    return group(aircraft('fighter'),'translate(2 6) scale(.53)')+path('M9 50H55V58H9Z','url(#steel)')+rect(12,43,6,8,SHADE)+rect(45,43,6,8,SHADE)
def shipyard():
    return group(ship('destroyer'),'translate(1 25) scale(.45)')+rect(10,7,6,32,GOLD)+path('M5 7H53V13H5Z','url(#brass)')+line('M13 14 31 7 M47 13V27',SILVER,2)
for id,body in {'map':map_art(),'economy':factory(),'production':production(),'science':science(),'government':government(),'diplomacy':diplomacy(),'military':helmet(),'ledger':ledger(),'logistics':group(truck(),'translate(2 17) scale(.54)'),'intelligence':radio()}.items():
    write('navigation',id,64,64,body,id)
for id,body in {'civilian':factory(),'armament':armament(),'vehicle':production(),'aircraft':aircraft_works(),'shipbuilding':shipyard(),'extract':mine(),'hydro':hydro(),'power':resources['energy'],'refinery':refinery(),'syntheticFuel':refinery(),'syntheticRubber':resources['rubber'],'storage':warehouse(),'expand':crane(),'repair':tools(),'retool':tools()}.items():
    write('industries',id,64,64,body,id)
for id,body in {'land':production(),'air':aircraft_works(),'naval':shipyard(),'industry':factory(),'electronics':radio(),'logistics':group(truck(),'translate(2 17) scale(.54)'),'science':science()}.items():
    write('research',id,64,64,body,id)


# Chrome SVGs are tracked, hand-authored masters, not auto-fit illustrations.
# Their fixed viewBoxes are part of the border-image and tiling contracts.
def register_chrome():
    from xml.etree import ElementTree

    specs = [
        (
            "frame",
            48,
            48,
            "Riveted gunmetal frame; 12-unit nine-slice on all four edges",
            "fixed-canvas chrome; border-image slice 12; transparent center",
        ),
        (
            "button",
            48,
            48,
            "Stamped olive-metal control; 12-unit nine-slice on all four edges",
            "fixed-canvas chrome; border-image slice 12; transparent center",
        ),
        (
            "campaign",
            1200,
            720,
            "Fictional military miniature campaign table at dusk",
            "fixed-canvas campaign background; right-weighted composition",
        ),
        (
            "plate",
            320,
            64,
            "Stamped technical instrument plate",
            "fixed-canvas decorative background",
        ),
        (
            "texture",
            96,
            96,
            "Low-contrast painted surface grain",
            "fixed-canvas seamless tile",
        ),
    ]
    for asset_id, width, height, description, variant in specs:
        source = ROOT / "chrome" / (asset_id + ".svg")
        root = ElementTree.parse(source).getroot()
        if (
            root.attrib.get("width") != str(width)
            or root.attrib.get("height") != str(height)
            or root.attrib.get("viewBox") != f"0 0 {width} {height}"
        ):
            raise ValueError(f"{source}: fixed chrome canvas has changed")
        manifest.append(
            dict(
                id=asset_id,
                kind="chrome",
                path=f"/assets/ui/chrome/{asset_id}.svg",
                width=width,
                height=height,
                origin="Original LLM-authored 2D vector artwork",
                tool="Direct SVG authoring; no external source or 3D inputs",
                recipe="Painted Military Miniatures chrome v1; tracked SVG is canonical master",
                license="Original project artwork; same terms as project",
                description=description,
                variant=variant,
                fallback="CSS surface or border; decorative only",
            )
        )


register_chrome()
(ROOT.parents[2] / "src/ui-art-manifest.json").write_text(json.dumps(manifest, indent=4) + "\n")
print(f"Registered {len(manifest)} original 2D assets (including fixed chrome)")
