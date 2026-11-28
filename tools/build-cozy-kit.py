"""Original infini.golf scenery. Run in a fresh Blender background process.

Editable .blend, individual GLBs, texture-free runtime geometry and card renders
are generated from the same source. Never opens or saves a user's Blender file.
"""
import bpy, math, json, hashlib, gzip, os
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/sources/cozy-garden'
ART = ROOT / 'apps/web/public/art/scenery'
OUT.mkdir(parents=True, exist_ok=True)
ART.mkdir(parents=True, exist_ok=True)
# This script is intended only for a factory-startup background scene.
if not bpy.app.background:
    raise RuntimeError('Run this generator in an isolated background Blender session.')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

HEX = {'cream':'eadbbe','white':'fff2d9','sage':'7b9d79','pine':'355b49',
       'mint':'9ab6a0','coral':'d7826b','rose':'ecad99','wood':'a87850',
       'bark':'765b43','lavender':'afa2c6','gold':'e8bf70','water':'78bbc0',
       'soil':'5c6650','stone':'b1b2a0','ink':'213e35'}
def linear(x): return x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4
MATS={}
for key,value in HEX.items():
    rgb=tuple(linear(int(value[i:i+2],16)/255) for i in (0,2,4))
    m=bpy.data.materials.new('Cozy '+key);m.diffuse_color=(*rgb,1);m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=(*rgb,1);shader.inputs['Roughness'].default_value=.82
    MATS[key]=m

assets=[]; active=None
def finish(obj,name,color):
    obj.name=name;obj.data.materials.append(MATS[color])
    for collection in list(obj.users_collection): collection.objects.unlink(obj)
    active.objects.link(obj)
    return obj
def box(name,loc,size,color,bevel=.025,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot)
    o=bpy.context.object;o.scale=size;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=o.modifiers.new('Soft crafted edges','BEVEL');mod.width=min(bevel,min(size)/4);mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
        o.modifiers.new('Weighted corners','WEIGHTED_NORMAL')
    return finish(o,name,color)
def cyl(name,loc,r,h,color,vertices=12,rot=(0,0,0),r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r,radius2=r if r2 is None else r2,depth=h,location=loc,rotation=rot)
    return finish(bpy.context.object,name,color)
def ell(name,loc,size,color,detail=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail,radius=1,location=loc)
    o=bpy.context.object;o.scale=size;return finish(o,name,color)
def tor(name,loc,r,t,color,rot=(0,0,0),major=16):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=major,minor_segments=6,location=loc,rotation=rot)
    return finish(bpy.context.object,name,color)
def mesh(name,verts,faces,color):
    d=bpy.data.meshes.new(name);d.from_pydata(verts,[],faces);d.update();o=bpy.data.objects.new(name,d);active.objects.link(o);d.materials.append(MATS[color]);return o
def beam(name,a,b,r,color):
    mid=(Vector(a)+Vector(b))/2;direction=Vector(b)-Vector(a)
    o=cyl(name,mid,r,direction.length,color,8);o.rotation_mode='QUATERNION';o.rotation_quaternion=direction.to_track_quat('Z','Y');return o
def roof(name,cx,cy,z,w,d,h,color):
    # Two pitched roof surfaces with thickness; open beneath, no filled doorway.
    for sign in (-1,1):
        verts=[(cx,cy-d/2,z+h),(cx+sign*w/2,cy-d/2,z),(cx+sign*w/2,cy+d/2,z),(cx,cy+d/2,z+h)]
        verts += [(x,y,zz-.08) for x,y,zz in verts]
        mesh(name+str(sign),verts,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],color)
def flower(x,y,z,color='coral',size=.1):
    beam('Flower stem',(x,y,z-.24),(x,y,z),.016,'pine')
    for i in range(5):
        a=i*math.tau/5;ell('Petal',(x+math.cos(a)*size*.75,y+math.sin(a)*size*.75,z),(size*.64,size*.64,size*.4),color)
    ell('Flower heart',(x,y,z+.025),(size*.42,size*.42,size*.34),'gold')
def leaves(x,y,z,s=.15):
    for i in range(3):
        a=i*2.1;ell('Leaf',(x+math.cos(a)*s*.6,y+math.sin(a)*s*.6,z),(s,s*.6,s*.42),'sage')
def start(id,w,d,h):
    global active
    active=bpy.data.collections.new(id);bpy.context.scene.collection.children.link(active)
    assets.append({'id':id,'collection':active,'target':(w,d,h)})

start('tea-cottage',2.4,1.85,2.3)
box('Cream plaster',(0,0,.78),(1.75,1.32,1.5),'cream',.08)
box('Stone foundation',(0,0,.09),(1.92,1.49,.18),'stone',.06)
roof('Coral shingle roof',0,0,1.48,2.2,1.75,.66,'coral')
for s in (-1,1):
    for row in range(3):
        x=s*(.2+row*.32);z=2.14-abs(x)*.6
        for col in range(5):
            box('Shingle',(x,-.69+col*.34,z+.025),(.34,.315,.045),'rose' if (row+col)%4==0 else 'coral',.015,rot=(0,s*.53,0))
box('Sage door',(0,-.68,.48),(.43,.08,.79),'pine',.04)
box('Door inset',(0,-.73,.56),(.31,.025,.43),'sage',.025)
ell('Brass doorknob',(.14,-.76,.48),(.025,.025,.025),'gold')
for x in (-.57,.57):
    box('Window frame',(x,-.705,.98),(.42,.08,.49),'wood',.025)
    box('Warm glass',(x,-.755,.98),(.32,.025,.39),'gold',.015)
    box('Window mullion',(x,-.779,.98),(.035,.018,.39),'cream',.008)
    box('Window transom',(x,-.779,.98),(.32,.018,.035),'cream',.008)
    box('Flower box',(x,-.77,.66),(.49,.23,.18),'mint',.03)
    for j in range(3): flower(x+(j-1)*.13,-.8,.87,'lavender',.065)
box('Chimney',(.5,.34,1.91),(.25,.28,.52),'cream',.04)
box('Chimney crown',(.5,.34,2.18),(.31,.34,.09),'stone',.02)
tor('Tea sign',(0,-.77,1.39),.12,.025,'wood',rot=(math.pi/2,0,0))
cyl('Sign face',(0,-.77,1.39),.115,.03,'gold',rot=(math.pi/2,0,0))

start('garden-gazebo',2.4,2.4,2.6)
cyl('Octagonal terrace',(0,0,.1),1.07,.2,'cream',8)
cyl('Deck',(0,0,.215),1,.07,'wood',8)
for i in range(6):
    a=i*math.tau/6;x,y=.82*math.cos(a),.82*math.sin(a)
    box('Pavilion post',(x,y,1.12),(.1,.1,1.86),'cream',.018)
    cyl('Post foot',(x,y,.34),.095,.16,'pine',8)
    if i not in (3,4):
        b=(i+1)*math.tau/6;beam('Rail',(x,y,.88),(.82*math.cos(b),.82*math.sin(b),.88),.04,'cream')
    beam('Roof brace',(x,y,1.63),(x*.65,y*.65,1.98),.035,'wood')
cyl('Eaves',(0,0,1.98),1.13,.12,'pine',8)
cyl('Mint pavilion roof',(0,0,2.23),1.17,.47,'sage',8,r2=.25)
cyl('Roof cap',(0,0,2.49),.22,.13,'cream',8,r2=.05)
ell('Finial',(0,0,2.58),(.075,.075,.1),'gold')
for x in (-.58,.58):box('Seat',(x,.15,.53),(.26,.78,.11),'wood',.025)

start('flower-cart',1.9,1.05,1.65)
box('Cart base',(0,0,.47),(1.15,.66,.17),'wood',.025)
box('Dark soil',(0,0,.73),(1.08,.56,.08),'soil',.01)
for y in (-.33,.33):
    for i in range(3):box('Slatted sides',(0,y,.55+i*.1),(1.19,.065,.07),'cream',.01)
for x in (-.57,.57):box('Cart end',(x,0,.63),(.06,.68,.34),'wood',.02)
for y in (-.43,.43):
    tor('Wooden wheel',(-.3,y,.3),.25,.048,'bark',rot=(math.pi/2,0,0),major=12)
    cyl('Wheel hub',(-.3,y,.3),.07,.12,'gold',8,rot=(math.pi/2,0,0))
    for i in range(6):
        a=i*math.tau/6;beam('Wheel spoke',(-.3,y,.3),(-.3+math.sin(a)*.23,y,.3+math.cos(a)*.23),.018,'wood')
for y in (-.25,.25):beam('Handle',(.53,y,.48),(.97,y,.72),.035,'wood')
beam('Handle bar',(.97,-.25,.72),(.97,.25,.72),.035,'bark')
for i in range(9):
    x=(i%3-1)*.33;y=(i//3-1)*.19;z=.93+(i%2)*.14
    leaves(x,y,.84,.16);flower(x,y,z,['coral','gold','lavender'][i%3],.11)
for x in (-.5,.5):beam('Canopy posts',(x,.22,.65),(x,.22,1.42),.022,'pine')
box('Scalloped canopy',(0,.19,1.44),(1.26,.3,.085),'sage',.035)
for i in range(7):ell('Canopy scallop',(-.53+i*.177,.04,1.4),(.09,.06,.095),'cream' if i%2 else 'sage')

start('wishing-well',1.5,1.35,1.95)
for row in range(3):
    for i in range(10):
        a=(i+row*.5)*math.tau/10
        box('Well stone',(.42*math.cos(a),.42*math.sin(a),.12+row*.17),(.26,.19,.15),'stone' if i%3 else 'cream',.035,rot=(0,0,a+math.pi/2))
cyl('Still water',(0,0,.1),.34,.02,'water',16)
for x in (-.57,.57):box('Well roof post',(x,0,.9),(.11,.13,1.64),'wood',.025)
roof('Well roof',0,0,1.51,1.47,1.15,.32,'sage')
beam('Winding axle',(-.65,0,1.08),(.7,0,1.08),.06,'bark')
tor('Rope spool',(0,0,1.08),.085,.016,'cream',rot=(0,math.pi/2,0),major=12)
beam('Rope',(0,0,1.04),(0,0,.54),.014,'cream')
cyl('Bucket',(0,0,.51),.12,.2,'wood',10,r2=.15)
tor('Bucket rim',(0,0,.62),.145,.02,'cream',major=12)
beam('Crank',(.72,0,1.08),(.72,0,.9),.025,'gold');beam('Crank grip',(.72,0,.9),(.81,0,.9),.04,'bark')
for i in range(4):ell('Moss',(-.4+i*.23,-.42,.27),(.14,.1,.06),'sage')

start('lily-pond',2,1.45,.38)
o=cyl('Pond rim',(0,0,.065),.94,.12,'stone',20);o.scale.y=.67
o=cyl('Still blue water',(0,0,.135),.84,.03,'water',20);o.scale.y=.66
for i in range(11):
    a=i*math.tau/11;ell('Smooth edging stone',(.84*math.cos(a),.54*math.sin(a),.12),(.19,.13,.095),'cream' if i%3==0 else 'stone')
for x,y,s in [(-.3,.1,.17),(.35,.18,.13),(-.08,-.25,.14)]:
    cyl('Lily pad',(x,y,.17),s,.015,'sage',10);flower(x+.03,y,.215,'rose',s*.5)
ell('Frog body',(.41,-.32,.21),(.16,.12,.09),'sage')
for x in (.34,.47):
    ell('Frog eye',(x,-.37,.28),(.048,.045,.049),'mint')
    ell('Frog pupil',(x,-.407,.291),(.018,.012,.019),'ink')

start('picnic-nook',2.15,1.75,1.05)
for y in (-.22,0,.22):box('Table plank',(0,y,.77),(1.74,.19,.095),'wood',.022)
for y in (-.63,.63):
    for offset in (-.085,.085):box('Bench plank',(0,y+offset,.43),(1.84,.15,.08),'cream',.02)
for x in (-.58,.58):
    for sign in (-1,1):beam('A frame',(x,sign*.47,.05),(x,-sign*.23,.76),.06,'pine')
    beam('Bench support',(x,-.81,.34),(x,.81,.34),.047,'wood')
box('Coral runner',(0,0,.824),(.4,.62,.016),'rose',.008)
for x in (-.49,.49):
    cyl('Tea saucer',(x,0,.837),.12,.02,'cream',12)
    cyl('Tea cup',(x,0,.897),.065,.105,'mint',12)
    tor('Cup handle',(x+.079,0,.9),.034,.012,'mint',rot=(math.pi/2,0,0),major=10)
cyl('Teapot',(0,0,.926),.1,.17,'cream',12,r2=.08)
ell('Teapot lid',(0,0,1.02),(.083,.083,.028),'gold')

start('lantern-post',.65,.65,2)
cyl('Stone foot',(0,0,.06),.19,.12,'stone',8)
box('Garden post',(0,0,.84),(.085,.085,1.59),'pine',.018)
beam('Crooked arm',(0,0,1.56),(.19,0,1.77),.035,'pine')
beam('Lamp hanger',(.19,0,1.77),(.27,0,1.68),.025,'pine')
box('Warm glass',(.22,0,1.49),(.25,.25,.28),'gold',.03)
for x in (.07,.37):
    for y in (-.15,.15):beam('Lantern frame',(x,y,1.32),(x,y,1.66),.018,'pine')
cyl('Lamp roof',(.22,0,1.7),.27,.15,'pine',4,r2=.03,rot=(0,0,math.pi/4))
box('Lamp base',(.22,0,1.31),(.34,.34,.05),'pine',.02)

start('lavender-planter',1.4,.7,1)
box('Rounded planter',(0,0,.23),(1.27,.58,.43),'cream',.07)
box('Planter rim',(0,0,.45),(1.37,.67,.085),'stone',.035)
box('Soil',(0,0,.495),(1.17,.48,.016),'soil',.01)
for i in range(7):
    x=(i%4-1.5)*.27;y=.11 if i<4 else -.13
    leaves(x,y,.56,.15)
    h=.67+(i%3)*.07;beam('Lavender stem',(x,y,.5),(x,y,h+.11),.012,'pine')
    for j in range(3):ell('Lavender blossoms',(x,y,h+j*.055),(.045-j*.007,.045-j*.007,.045),'lavender')

start('mushroom-grove',1,.9,.85)
for x,y,s in [(-.22,0,1),(.2,.16,.68),(.2,-.18,.46)]:
    cyl('Pale mushroom stem',(x,y,.24*s),.075*s,.44*s,'cream',10,r2=.06*s)
    o=ell('Coral cap',(x,y,.48*s),(.29*s,.29*s,.16*s),'coral',2)
    for i in range(5):
        a=i*math.tau/5;ell('Cap speckle',(x+.14*s*math.cos(a),y+.14*s*math.sin(a),.608*s),(.045*s,.035*s,.012*s),'white')
for i in range(4):ell('Moss stone',(-.33+i*.2,.18 if i%2 else -.23,.07),(.13,.14,.07),'sage')

start('birdhouse',.85,.85,1.8)
cyl('Base',(0,0,.06),.24,.12,'stone',8)
box('Weathered post',(0,0,.63),(.11,.11,1.22),'wood',.02)
box('Birdhouse',(0,0,1.36),(.48,.38,.53),'cream',.035)
roof('Birdhouse roof',0,0,1.6,.67,.56,.23,'coral')
cyl('Dark entrance',(0,-.199,1.42),.08,.018,'ink',12,rot=(math.pi/2,0,0))
beam('Perch',(0,-.2,1.28),(0,-.4,1.28),.024,'wood')
ell('Little bird',(.1,-.35,1.36),(.083,.07,.08),'sage')
ell('Bird head',(.1,-.39,1.43),(.051,.046,.05),'mint')
ell('Bird eye',(.134,-.426,1.44),(.011,.011,.011),'ink')
cyl('Bird beak',(.1,-.447,1.42),.022,.05,'gold',6,rot=(math.pi/2,0,0),r2=0)

start('bunny-topiary',1,.85,1.3)
cyl('Round planter',(0,0,.16),.36,.3,'cream',12,r2=.4)
tor('Planter lip',(0,0,.32),.4,.035,'stone')
cyl('Soil',(0,0,.33),.36,.018,'soil',12)
ell('Bunny body',(0,0,.64),(.28,.24,.33),'sage',2)
ell('Bunny head',(0,-.1,.94),(.21,.18,.19),'sage',2)
for x in (-.11,.11):
    o=ell('Tall ears',(x,-.075,1.21),(.073,.064,.23),'sage',2);o.rotation_euler.y=-x*.7
    ell('Inner ear',(x,-.13,1.23),(.033,.018,.14),'mint')
    ell('Dark eye',(x,-.265,.97),(.016,.012,.022),'ink')
ell('Nose',(0,-.285,.916),(.023,.016,.02),'rose')
ell('Cotton tail',(0,.24,.54),(.13,.12,.13),'mint')
for x in (-.15,.15):ell('Bunny paws',(x,-.14,.38),(.12,.16,.06),'sage')
box('Plant label',(0,-.39,.18),(.17,.018,.09),'wood',.012)

start('stone-arch',2,.7,2.3)
for x in (-.7,.7):
    box('Column foot',(x,0,.08),(.48,.59,.16),'stone',.04)
    for row in range(5):box('Cut stone',(x,0,.25+row*.23),(.33,.39,.205),'cream' if row%2 else 'stone',.035)
# Half-ring wedge stones keep a real open arch silhouette.
for i in range(9):
    a0=i*math.pi/9+.015;a1=(i+1)*math.pi/9-.015
    verts=[]
    for y in (-.215,.215):
        for r,a in [(.56,a0),(.86,a0),(.86,a1),(.56,a1)]:verts.append((r*math.cos(a),y,1.29+r*math.sin(a)))
    mesh('Arch voussoir',verts,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'cream' if i%3 else 'stone')
for i in range(10):
    a=.25+i*.245;x=.88*math.cos(a);z=1.29+.88*math.sin(a)
    ell('Ivy leaf',(x,-.255,z),(.12,.035,.085),'sage' if i%2 else 'pine')
for i in range(4):flower(-.77,-.29,.4+i*.22,'rose',.058)

# Bake world transforms, center each silhouette, ground it, and fit metadata.
deps=bpy.context.evaluated_depsgraph_get();payload={};records=[]
for asset in assets:
    collection=asset['collection'];objects=list(collection.objects);world=[]
    for obj in objects:
        evaluated=obj.evaluated_get(deps);me=evaluated.to_mesh()
        world.extend(obj.matrix_world@v.co for v in me.vertices);evaluated.to_mesh_clear()
    lo=Vector(tuple(min(v[i] for v in world) for i in range(3)));hi=Vector(tuple(max(v[i] for v in world) for i in range(3)))
    # Fit actual geometry, leaving a small clearance within declared footprint.
    size=hi-lo;target=asset['target'];factor=min(target[i]/size[i] for i in range(3))*.98
    center=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
    for obj in objects:
        obj.location=(obj.location-center)*factor;obj.scale*=factor
    bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
    positions=[];normals=[];colors=[];indices=[];unique={}
    for obj in objects:
        evaluated=obj.evaluated_get(deps);me=evaluated.to_mesh();me.calc_loop_triangles();normal_matrix=obj.matrix_world.to_3x3().inverted().transposed()
        for tri in me.loop_triangles:
            color=tuple(me.materials[tri.material_index].diffuse_color[:3]);n=(normal_matrix@tri.normal).normalized()
            for vi in tri.vertices:
                v=obj.matrix_world@me.vertices[vi].co
                row=tuple(round(n,5) for n in (v.x,v.z,-v.y,n.x,n.z,-n.y,*color))
                if row not in unique:
                    unique[row]=len(positions)//3;positions.extend(row[:3]);normals.extend(row[3:6]);colors.extend(row[6:])
                indices.append(unique[row])
        evaluated.to_mesh_clear()
    payload[asset['id']]={'positions':positions,'normals':normals,'colors':colors,'indices':indices}
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    path=OUT/(asset['id']+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_cameras=False,export_lights=False)
    records.append({'id':asset['id'],'triangles':len(indices)//3,'vertices':len(positions)//3,'declaredBounds':{'width':target[0],'depth':target[1],'height':target[2]},'glbSha256':hashlib.sha256(path.read_bytes()).hexdigest()})

# Millimetre positions and normalized 8-bit normals/linear colors keep the
# web payload small. Editable GLBs above retain full authored precision.
for model in payload.values():
    model['positions']=[round(v*1000) for v in model['positions']]
    model['normals']=[round(v*127) for v in model['normals']]
    model['colors']=[round(v*255) for v in model['colors']]
raw=json.dumps(payload,separators=(',',':'))+'\n'
(ROOT/'apps/web/src/assets/cozy-garden.json').write_text(raw,encoding='utf8')
manifest={'author':'Phoenix Feather Studios','source':'Original geometry generated with Blender; no third-party model or texture inputs.','blenderVersion':bpy.app.version_string,'models':records,'totalTriangles':sum(r['triangles'] for r in records),'jsonBytes':len(raw.encode()),'gzipBytes':len(gzip.compress(raw.encode(),mtime=0)),'runtimeTextureRequests':0}
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
(OUT/'README.txt').write_text('infini.golf Cozy Garden kit\nOriginal commissioned studio art — Phoenix Feather Studios.\nRebuild: Blender background factory startup, --python tools/build-cozy-kit.py\nIndividual GLBs and the editable blend source are included. No external models or textures.\nScenery is decorative and must sit outside playable floor.\n',encoding='utf8')

# Consistent orthographic thumbnails rendered from the actual authored meshes.
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True
scene.render.resolution_x=320;scene.render.resolution_y=280;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.world.color=(.45,.45,.45);scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.68,.72,.63,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.5
scene.view_settings.view_transform='AgX'
stage=bpy.data.collections.new('Render studio');scene.collection.children.link(stage);active=stage
box('Cream backdrop',(0,0,-.07),(200,200,.1),'white',0)
bpy.ops.object.light_add(type='AREA',location=(-3,-4,7));key=bpy.context.object;key.name='Soft afternoon light';key.data.energy=500;key.data.shape='DISK';key.data.size=5
key.rotation_euler=(Vector((0,0,.5))-key.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(4,-6,4));camera=bpy.context.object;scene.camera=camera;camera.data.type='ORTHO'
for asset in assets:
    for other in assets:other['collection'].hide_render=other is not asset
    h=asset['target'][2];camera.location=(4,-6,3.8);camera.rotation_euler=(Vector((0,0,h*.43))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale=max(asset['target'][0]*1.4,asset['target'][1]*1.4,h*1.35)
    scene.render.filepath=str(ART/(asset['id']+'.png'));bpy.ops.render.render(write_still=True)

# A contact sheet in a genuinely editable Blender scene.
for i,asset in enumerate(assets):
    asset['collection'].hide_render=False
    for obj in asset['collection'].objects:obj.location+=Vector(((i%4-1.5)*3.5,(i//4-1)*3.5,0))
scene.render.resolution_x=1600;scene.render.resolution_y=1100;scene.cycles.samples=32
camera.location=(10,-17,17);camera.rotation_euler=(Vector((0,0,.3))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.ortho_scale=16
scene.render.filepath=str(OUT/'cozy-garden-gallery.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'cozy-garden.blend'))
bpy.ops.render.render(write_still=True)
print(json.dumps({'status':'complete','models':len(assets),'triangles':manifest['totalTriangles'],'gzipBytes':manifest['gzipBytes']}))
