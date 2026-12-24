"""Download the CC0 Poly Haven assets the scenes use into tools/.cache (git-ignored)."""
import json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')
UA = {'User-Agent': 'asset-pipeline'}

MODELS = '''sofa_02 ArmChair_01 vintage_grandfather_clock_01 side_table_tall_01 marble_bust_01 vintage_oil_lamp Chandelier_02
fancy_picture_frame_01 fancy_picture_frame_02 book_encyclopedia_set_01 round_wooden_table_01 mantel_clock_01
Rockingchair_01 wooden_table_02 Lantern_01 wicker_basket_01 wooden_axe wooden_stool_01 bull_head lantern_chandelier_01 throw_pillows_01 tree_stump_01
mid_century_lounge_chair modern_arm_chair_01 modern_wooden_cabinet modern_coffee_table_01 steel_frame_shelves_03 modern_ceiling_lamp_01
hanging_picture_frame_01 hanging_picture_frame_02 hanging_picture_frame_03 potted_plant_01 potted_plant_02 potted_plant_04 ceramic_vase_01 ceramic_vase_02 industrial_pipe_lamp
wall_clock side_table_01 clipboard office_notepads coffee_table_round_01 wooden_bowl_01
dry_branches_medium_01 dead_quiver_branch_01 dead_quiver_branch_02 dead_tree_trunk_02 boulder_01 rock_09 rock_07 namaqualand_boulder_04 namaqualand_boulder_05
moon_rock_01 moon_rock_03 moon_rock_05 stone_01 lambis_shell treasure_chest planter_pot_clay antique_ceramic_vase_01 ship_pinnace
fern_02 anthurium_botany_01 calathea_orbifolia_01 moss_01'''.split()
TEXTURES = '''herringbone_parquet rosewood_veneer1 rosewood_veneer_02 painted_plaster_wall fabric_pattern_07 weathered_brown_planks wood_trunk_wall raw_plank_wall
castle_brick_02_white plaster_stone_wall_01 laminate_floor_02 white_plaster_02 whitewashed_brick poly_wool_herringbone terrazzo_tiles wood_table_001 oak_wood_planks
coast_sand_05 gravelly_sand ganges_river_pebbles coral_gravel quatrefoil_jacquard_fabric brushed_concrete'''.split()
HDRIS = 'qwantani_dusk_2 snowy_forest hotel_rooftop_balcony suburban_garden'.split()


def get(url, path, size=0):
    if os.path.exists(path) and (not size or os.path.getsize(path) == size):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()
    assert not size or len(data) == size, url
    with open(path, 'wb') as f:
        f.write(data)


def files(name):
    p = f'{ROOT}/meta/{name}.json'
    get(f'https://api.polyhaven.com/files/{name}', p)
    return json.load(open(p))


def model(n):
    g = files(n)['gltf']['1k']['gltf']
    get(g['url'], f'{ROOT}/models/{n}/{n}.gltf', g['size'])
    for k, v in g['include'].items():
        get(v['url'], f'{ROOT}/models/{n}/{k}', v['size'])


def texture(n):
    f = files(n)
    for k, out in (('Diffuse' if 'Diffuse' in f else 'col_1', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm')):
        if k in f:
            v = f[k]['2k']['jpg']
            get(v['url'], f'{ROOT}/textures/{n}_{out}.jpg', v['size'])


def hdri(n):
    v = files(n)['hdri']['2k']['hdr']
    get(v['url'], f'{ROOT}/hdris/{n}.hdr', v['size'])


if __name__ == '__main__':
    get('https://api.polyhaven.com/assets?type=textures', f'{ROOT}/meta/_textures.json')
    with ThreadPoolExecutor(6) as ex:
        jobs = [(ex.submit(f, n), n) for f, l in ((model, MODELS), (texture, TEXTURES), (hdri, HDRIS)) for n in l]
        for j, n in jobs:
            try: j.result()
            except Exception as e: print('FAILED', n, repr(e))
