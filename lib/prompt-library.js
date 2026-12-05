/**
 * 视频提示词库。
 *
 * 入库标准来自 Wan2.2 官方示例的写法：它的训练数据带有「光线、构图、对比度、色调」
 * 的结构化标注，所以提示词必须把这些维度显式写出来，而不是丢一句 "cinematic" 了事。
 *
 * 每条模板按官方示例的顺序组织：
 *   风格标签 → 主体与动作 → 神态/材质细节 → 背景层次 → 光线 → 运镜 → 质感收束
 *
 * 另一个关键差异：**动作必须是可拍摄的物理事件**（油花溅起、手指按下、锅铲翻面），
 * 而不是 "缓缓摆动"。静态轻微运动正是生成结果看起来像照片的原因。
 */

/** @typedef {{ id:string, category:string, tags:string[], summary:string, camera:string, light:string, motion:string, prompt:string }} Template */

export const CATEGORIES = {
  food: '食物饮品',
  product: '产品广告',
  portrait: '人物',
  animal: '动物',
  landscape: '自然风景',
  city: '城市街景',
  action: '动作运动',
  macro: '微距细节',
  interior: '室内空间',
  abstract: '抽象概念',
}

/** @type {Template[]} */
export const TEMPLATES = [
  // ---------------------------------------------------------------- 食物
  {
    id: 'food-sizzle-pan',
    category: 'food',
    tags: ['煎', '油', '滋滋', '香肠', '肉', '锅', 'sausage', 'sizzle', 'pan', 'fry', 'oil', 'bacon'],
    summary: '煎锅里油脂翻滚、油花溅起的动态特写',
    camera: '低角度微距，缓慢推近',
    light: '暖色侧光 + 厨房实用光，高光落在油面上',
    motion: '强（油花飞溅、蒸汽升腾）',
    prompt:
      'Food commercial macro shot. Thick pork sausages searing in a cast-iron pan, rendered fat bubbling around the casings, tiny oil droplets spitting upward and catching the light, dense steam curling off the surface. Golden crust forming on the underside, moisture beading on the skin. Shallow depth of field, background falls into warm kitchen bokeh. Harsh warm side light rakes across the pan, specular highlights sliding over the oil. Camera low and close, slow push-in on the sausages. Photorealistic, high detail, appetizing warm tones.',
  },
  {
    id: 'food-slice-reveal',
    category: 'food',
    tags: ['切', '断面', '掰开', '剖面', '香肠', '肉', 'slice', 'cut', 'cross-section', 'brisket'],
    summary: '切开/掰开的断面特写，露出内部纹理',
    camera: '固定机位微距，浅景深',
    light: '柔和顶光 + 侧逆光勾边',
    motion: '中（刀刃下行、断面张开）',
    prompt:
      'Food commercial extreme close-up. A knife passes slowly through a cooked pork sausage, the blade parting the casing and revealing a coarse, juicy cross-section of ground meat with visible fat marbling. Juice beads at the cut edge and glistens. The two halves open slightly, releasing a wisp of steam. Soft top light plus a cool rim light separating the meat from a dark wooden board. Shallow depth of field, tack-sharp on the cut face. Photorealistic macro, rich warm reds.',
  },
  {
    id: 'food-hanging-dry',
    category: 'food',
    tags: ['风干', '挂', '晾', '香肠', '腊', 'hang', 'cure', 'dry', 'sausage', 'drying'],
    summary: '成串香肠悬挂风干，有气流与轻微摆动',
    camera: '中景缓慢横移，低机位仰拍',
    light: '侧向自然光，长条高光沿肠衣滑动',
    motion: '中（气流感、轻微摆动、尘埃浮动）',
    prompt:
      'Documentary-style food shot. Rows of handmade pork sausage links hanging from stainless steel hooks in a tiled drying room, casings taut and slightly wrinkled, speckled with coarse black pepper. A faint draught makes the whole row sway together, swinging on their hooks. Warm afternoon light enters from the left, drawing a long specular streak down each glossy casing, dust motes drifting in the beam. Camera at chest height, slow lateral truck left to right. Photorealistic, natural color, shallow depth of field on the nearest links.',
  },
  {
    id: 'food-steam-bowl',
    category: 'food',
    tags: ['汤', '热气', '面', '碗', 'steam', 'soup', 'noodle', 'bowl', 'hot'],
    summary: '热汤面/汤品冒热气，蒸汽在逆光中成形',
    camera: '45 度俯拍，静止三脚架',
    light: '逆光打透蒸汽',
    motion: '中（蒸汽涌动、汤面微颤）',
    prompt:
      'Food commercial 45-degree shot. A steaming bowl of noodle soup on a dark slate table, thick steam rising and curling in the air, broth trembling slightly as a spoon is lowered in. Chopped scallions and chili oil floating on the surface, a soft-boiled egg halved on top. Strong backlight cuts through the steam making it glow, the bowl rim catching a warm highlight. Static tripod, focus locked on the broth surface. Photorealistic, deep shadows, rich saturated color.',
  },
  {
    id: 'food-pour-sauce',
    category: 'food',
    tags: ['浇', '淋', '酱汁', '倒', 'pour', 'sauce', 'drizzle', 'syrup'],
    summary: '酱汁缓缓浇下，流体在食物表面铺开',
    camera: '微距侧拍，慢动作质感',
    light: '侧逆光让流体发亮',
    motion: '强（连续流动）',
    prompt:
      'Food commercial extreme close-up, high-speed feel. A glossy amber sauce pours from above in a thin steady stream, landing on grilled meat and spreading slowly across the seared surface, pooling in the crevices. The liquid catches a bright specular line along its curve and drips off the edge. Cool blue rim light against warm food tones. Camera locked off, macro lens, extremely shallow depth of field, only the impact point in focus. Photorealistic, viscous and appetizing.',
  },

  // ---------------------------------------------------------------- 产品
  {
    id: 'product-hero-orbit',
    category: 'product',
    tags: ['产品', '广告', '静物', '环绕', 'product', 'hero', 'orbit', 'packshot', 'studio'],
    summary: '产品静物环绕运镜，控制反光',
    camera: '360 度缓慢环绕，微距',
    light: '大面积柔光箱 + 边缘轮廓光',
    motion: '弱但连续（镜头本身在动）',
    prompt:
      'Premium product commercial. A matte ceramic bottle standing on a dark reflective surface, camera orbiting slowly around it at eye level, the reflection sliding beneath. Two large softboxes shape a long clean highlight down one side, a thin rim light separates the silhouette from the black background. Subtle floating dust in the light beam. Extremely shallow depth of field, tack-sharp product edges. Photorealistic, controlled studio lighting, luxury minimal aesthetic.',
  },
  {
    id: 'product-explode',
    category: 'product',
    tags: ['拆解', '爆炸图', '零件', '结构', 'explode', 'teardown', 'components'],
    summary: '产品部件在空中分离展示结构',
    camera: '正面固定，零件轴向分离',
    light: '均匀冷白棚光',
    motion: '强（部件飞散/聚拢）',
    prompt:
      'Technical product commercial. A compact device suspended in a dark void, then its components separate along their axis — shell panels drifting apart, circuit board sliding out, screws and gears fanning into a loose exploded view, each part rotating slowly. Clean cool white studio lighting from above and behind, soft gradient background. Camera fixed dead center, wide enough to hold the whole assembly. Photorealistic, precise mechanical detail, subtle motion blur on the moving parts.',
  },
  {
    id: 'product-water-splash',
    category: 'product',
    tags: ['水花', '溅', '防水', 'splash', 'water', 'drop', 'impact'],
    summary: '产品入水或水花冲击的瞬间',
    camera: '高速摄影感，微距',
    light: '背光打透水珠',
    motion: '极强（瞬间冻结的水花）',
    prompt:
      'High-speed product commercial. A small device drops into clear water, the surface breaking into a crown of droplets frozen mid-flight, bubbles trailing down, refracted light bending through the splash. Backlit so every droplet glows at the rim, dark blue gradient behind. Camera at water level, macro lens, everything razor sharp. Photorealistic, crisp specular detail, cool aquatic color palette.',
  },

  // ---------------------------------------------------------------- 人物
  {
    id: 'portrait-micro-expression',
    category: 'portrait',
    tags: ['人物', '表情', '特写', '微笑', 'portrait', 'face', 'expression', 'closeup', 'smile'],
    summary: '人物面部特写，微表情变化',
    camera: '固定特写，极浅景深',
    light: '柔和窗光，单侧',
    motion: '中（眼神、嘴角、呼吸）',
    prompt:
      'Cinematic portrait close-up. A woman in her early thirties faces slightly away from camera, then turns her eyes to the lens. Her expression shifts gradually — the corners of her mouth lifting into a small knowing smile, a breath moving her shoulders. Fine skin texture and stray hairs catch the light, eyelashes casting faint shadows. Soft window light from the left, deep falloff into shadow on the right, background dissolved into muted bokeh. Static camera, 85mm equivalent, shallow depth of field. Photorealistic, natural color.',
  },
  {
    id: 'portrait-walk-toward',
    category: 'portrait',
    tags: ['走路', '走来', '迎面', '人物', 'walk', 'approach', 'street', 'moving'],
    summary: '人物朝镜头走来，背景流动',
    camera: '后退跟拍（dolly back）',
    light: '城市环境光/黄昏',
    motion: '强（持续位移）',
    prompt:
      'Cinematic tracking shot. A young man walks steadily toward the camera down a narrow city street, coat moving with his stride, hands in pockets, gaze meeting the lens. The camera retreats at the same speed, keeping him centered while the street slides past behind him. Warm late-afternoon sun comes from behind the camera, lighting his face evenly, storefront lights beginning to glow in the background bokeh. Medium shot, 50mm, shallow depth of field. Photorealistic, natural motion, subtle handheld float.',
  },
  {
    id: 'portrait-hands-work',
    category: 'portrait',
    tags: ['手', '操作', '动作', '细节', 'hand', 'hands', 'working', 'typing', 'craft'],
    summary: '手部操作特写（最能体现真实感）',
    camera: '微距俯拍，固定',
    light: '柔和侧光显纹理',
    motion: '强（手指连续动作）',
    prompt:
      'Commercial insert shot, hands only. A pair of adult hands works confidently — fingers pressing a key, tightening a small screw, folding fabric. Every tendon and knuckle reads clearly, skin texture and short nails visible, a faint sheen of natural moisture. Warm soft light from upper left rakes across the hands, casting a soft shadow onto the work surface. Camera locked overhead at a slight angle, macro framing, shallow depth of field. Photorealistic, no face, clean hands, natural motion.',
  },

  // ---------------------------------------------------------------- 动物
  {
    id: 'animal-cat-surfboard',
    category: 'animal',
    tags: ['猫', '动物', '海边', 'cat', 'animal', 'beach', 'pet'],
    summary: '动物在自然环境中的拟人姿态（官方示例风格）',
    camera: '特写缓慢推近',
    light: '清透日光，蓝天反光',
    motion: '中（毛发抖动、眨眼、海风）',
    prompt:
      'Summer beach vacation style. A white cat wearing small sunglasses sits upright on a surfboard, fluffy fur lifted by the sea breeze, ears twitching. It gazes directly into the camera with a relaxed, unbothered expression, blinking slowly. Blurred beach scenery forms the background — crystal-clear water, distant green hills, a blue sky dotted with white clouds. Warm sunlight from the front, soft reflections off the wet board. Slow push-in to a close-up that highlights the fur detail. Photorealistic, bright and refreshing.',
  },
  {
    id: 'animal-bird-takeoff',
    category: 'animal',
    tags: ['鸟', '飞', '起飞', '翅膀', 'bird', 'fly', 'wing', 'takeoff'],
    summary: '鸟类起飞瞬间，翅膀与气流',
    camera: '低机位跟摇',
    light: '逆光勾边',
    motion: '极强（爆发式动作）',
    prompt:
      'Wildlife cinematography. A large bird pushes off from a wooden post, wings snapping open and driving down hard, feathers separating under the load, dust and loose down swirling away. It lifts through the frame and climbs out of shot. Shot backlit against a bright hazy sky so the wing edges glow and the body reads as silhouette. Camera low, tilting up to follow the ascent, slight motion blur on the wing tips. Photorealistic, high shutter feel, natural color.',
  },

  // ---------------------------------------------------------------- 风景
  {
    id: 'landscape-golden-aerial',
    category: 'landscape',
    tags: ['风景', '航拍', '日出', '山', '海', 'landscape', 'aerial', 'sunrise', 'mountain', 'drone'],
    summary: '黄金时刻航拍推进，地貌层次展开',
    camera: '无人机前推（aerial dolly in）',
    light: '黄金时刻低角度阳光，长投影',
    motion: '强（连续空间位移）',
    prompt:
      'Cinematic aerial shot at golden hour. A drone pushes slowly forward over a winding river valley, ridges layering into haze one behind another, low sun raking across the terrain and throwing long shadows from every tree. Mist sits in the valley floor and drifts. Warm orange light on the near slopes, cool blue in the shadows. Continuous forward dolly, horizon held level. Photorealistic, high dynamic range, filmic color grade.',
  },
  {
    id: 'landscape-rain-window',
    category: 'landscape',
    tags: ['雨', '窗', '水珠', 'rain', 'window', 'droplets', 'moody'],
    summary: '雨滴在玻璃上滑落，窗外失焦',
    camera: '微距固定，焦点从玻璃转到窗外',
    light: '冷调环境光 + 暖色光斑',
    motion: '中（水珠滑落、焦点位移）',
    prompt:
      'Moody cinematic shot. Rain runs down a window pane in fat irregular droplets, merging and streaking, each bead magnifying the blurred city lights behind it. Focus starts on the glass surface then racks slowly to the street beyond, where warm shop lights and passing headlights dissolve into bokeh. Cool blue-grey ambient light, warm accents from the street. Static camera, macro lens. Photorealistic, shallow depth of field, melancholic tone.',
  },

  // ---------------------------------------------------------------- 城市
  {
    id: 'city-night-neon',
    category: 'city',
    tags: ['城市', '夜景', '霓虹', '街道', 'city', 'night', 'neon', 'street', 'rain'],
    summary: '雨夜霓虹街道，反光与人流',
    camera: '手持缓移',
    light: '霓虹实用光，湿地面反光',
    motion: '强（人流、车灯、雨水）',
    prompt:
      'Cinematic night street shot. A narrow alley glows with layered neon signage — pink, cyan, sodium orange — reflecting in puddles across wet asphalt. Pedestrians pass through in ones and twos, umbrellas bobbing, a scooter slides by trailing spray. Steam vents from a grate and drifts through the colored light. Camera moves slowly forward at walking pace with a slight handheld float, shallow depth of field keeping the nearest sign sharp. Photorealistic, rich saturated color, deep blacks.',
  },
  {
    id: 'city-rush-timelapse',
    category: 'city',
    tags: ['延时', '车流', '人流', 'timelapse', 'traffic', 'light trails'],
    summary: '车流延时，光轨拉长',
    camera: '固定机位延时',
    light: '夜间车灯形成光轨',
    motion: '极强（时间压缩）',
    prompt:
      'Time-lapse city shot. A busy intersection at night, traffic compressing into continuous ribbons of red and white light trailing through the frame, crowds blurring across the crosswalk, building windows flickering as offices empty. Camera locked on a tripod at an elevated angle, long exposure look. Deep blue night sky, warm street lighting. Photorealistic, high contrast, smooth motion streaks.',
  },

  // ---------------------------------------------------------------- 动作
  {
    id: 'action-slowmo-impact',
    category: 'action',
    tags: ['动作', '慢动作', '冲击', '运动', 'action', 'slow motion', 'impact', 'sport'],
    summary: '高速动作的慢镜瞬间',
    camera: '跟拍 + 慢动作',
    light: '硬光，强对比',
    motion: '极强',
    prompt:
      'Sports commercial, high-speed slow motion. A runner plants a foot and pushes off, muscles firing, sweat droplets flying off the skin and hanging in the air, the track surface compressing under the shoe. Fabric ripples and snaps taut. Hard directional light from behind creates a rim outline and long shadows. Camera tracks alongside at ground level, 120fps feel, slight motion blur only at the extremities. Photorealistic, gritty texture, high contrast.',
  },
  {
    id: 'action-pour-coffee',
    category: 'action',
    tags: ['咖啡', '倒', '拉花', '手冲', 'coffee', 'pour', 'latte', 'barista'],
    summary: '手冲/拉花过程，流体与手势',
    camera: '45 度固定微距',
    light: '柔和窗光',
    motion: '强（连续倾倒）',
    prompt:
      'Craft coffee commercial. A barista pours steamed milk into a cup in a thin controlled stream, the surface swirling white into brown, a rosetta pattern forming. Steam rises past the cup, the kettle spout glinting. Hands steady, slight wrist rotation at the end. Soft window light from the left, warm tones, dark wood counter. Fixed 45-degree camera, macro framing, shallow depth of field. Photorealistic, tactile detail, cozy morning mood.',
  },

  // ---------------------------------------------------------------- 微距
  {
    id: 'macro-texture-drift',
    category: 'macro',
    tags: ['微距', '纹理', '细节', '材质', 'macro', 'texture', 'material', 'detail'],
    summary: '材质纹理微距漂移，凸显做工',
    camera: '微距横向漂移',
    light: '掠射光扫出凹凸',
    motion: '中（镜头移动 + 光在动）',
    prompt:
      'Macro material study. Camera drifts laterally across a brushed metal surface at extreme close range, the grain and micro-scratches sliding past, a single machining groove catching a blade of light. Dust particles settle and lift. Raking light from a low angle reveals every imperfection in relief, background entirely out of focus. Photorealistic, razor-sharp texture, neutral cool color, industrial precision feel.',
  },
  {
    id: 'macro-water-drop',
    category: 'macro',
    tags: ['水滴', '微距', '表面', 'water', 'drop', 'bead', 'surface'],
    summary: '水珠在表面滚落，折射背景',
    camera: '微距固定',
    light: '背光/侧逆光',
    motion: '中（水珠滚动合并）',
    prompt:
      'Macro product detail. Water beads sit on a hydrophobic surface, one bead rolls slowly, absorbing two smaller ones before breaking free and sliding down out of frame, leaving a faint trail. Each bead acts as a tiny lens, holding an inverted image of the warm light behind. Backlit with a cool rim, dark background. Camera locked, macro lens, extremely shallow depth of field. Photorealistic, crisp refraction, scientific clarity.',
  },

  // ---------------------------------------------------------------- 室内
  {
    id: 'interior-morning-window',
    category: 'interior',
    tags: ['室内', '清晨', '窗', '咖啡店', 'interior', 'morning', 'window', 'cafe', 'sunlight'],
    summary: '清晨室内，阳光与尘埃',
    camera: '缓慢推近（dolly in）',
    light: '低角度晨光穿透窗户',
    motion: '中（尘埃浮动、蒸汽）',
    prompt:
      'Cinematic interior shot at dawn. A quiet cafe interior, low morning sun cutting through tall windows as visible beams, dust motes drifting slowly through the light. Steam rises from a cup on the windowsill. Wooden furniture warm in the light, deep shadow in the corners. Camera dollies in slowly toward the window, shallow depth of field with the foreground dissolving. Photorealistic, warm amber and cool shadow contrast, calm intimate mood.',
  },
  {
    id: 'interior-rainy-room',
    category: 'interior',
    tags: ['室内', '雨', '安静', 'interior', 'rain', 'quiet', 'cozy', 'lamp'],
    summary: '雨天室内，暖灯与窗外雨声感',
    camera: '固定广角，缓慢推',
    light: '暖色台灯为主光，窗外冷光',
    motion: '中（雨、灯影、蒸汽）',
    prompt:
      'Cozy cinematic interior on a rainy afternoon. A small room lit by one warm table lamp, rain streaking the window beyond, cold grey daylight pressing in from outside. A person sits reading, turning a page slowly, steam curling from a mug beside them. Warm-cool color split across the frame. Camera on a tripod, very slow push-in, wide framing that shows the whole room. Photorealistic, soft contrast, intimate and still.',
  },

  // ---------------------------------------------------------------- 抽象
  {
    id: 'abstract-ink-bloom',
    category: 'abstract',
    tags: ['抽象', '墨', '流体', '色彩', 'abstract', 'ink', 'fluid', 'color'],
    summary: '颜料在水中扩散的抽象流体',
    camera: '微距固定，慢速',
    light: '背光透射',
    motion: '强（持续扩散）',
    prompt:
      'Abstract fluid cinematography. Drops of deep magenta and cyan ink fall into clear water and bloom outward in slow curling tendrils, swirling without mixing, threads of color folding into each other. Shot backlit so the dye glows translucent against a dark field, edges luminous. Camera locked, macro, everything in slow motion. Photorealistic fluid dynamics, rich saturated color, meditative pacing.',
  },
  {
    id: 'abstract-light-sweep',
    category: 'abstract',
    tags: ['抽象', '光', '扫光', '科技', 'abstract', 'light', 'sweep', 'tech'],
    summary: '光带扫过暗面，科技感转场',
    camera: '横向扫移',
    light: '程序化光带',
    motion: '中（光线扫过）',
    prompt:
      'Tech abstract. A thin band of white light sweeps horizontally across a dark matte surface, revealing brushed texture and faint geometric grooves as it passes, leaving a fading afterglow. Fine particles in the air light up briefly inside the beam. Deep black background, minimalist composition. Camera moves with the light band at constant speed. Photorealistic, high contrast, precise and clinical.',
  },
]

/**
 * 用关键词给模板打分。
 *
 * 中文按整词包含匹配，英文按词边界匹配；`tags` 命中权重高于 `summary`。
 * 不做模糊语义匹配——宁可给"没找到"也不要瞎推荐。
 *
 * @param {string} query
 * @returns {{ template: Template, score: number, hits: string[] }[]}
 */
export function search(query) {
  const q = (query ?? '').toLowerCase().trim()
  if (!q) return []
  const scored = []

  for (const template of TEMPLATES) {
    let score = 0
    const hits = []
    for (const tag of template.tags) {
      const t = tag.toLowerCase()
      if (!t) continue
      // 英文标签要求词边界，中文直接包含
      const isWord = /^[a-z0-9 -]+$/.test(t)
      const matched = isWord
        ? new RegExp(`(^|[^a-z0-9])${t}([^a-z0-9]|$)`).test(q)
        : q.includes(t)
      if (matched) {
        score += 3
        hits.push(tag)
      }
    }
    // 类别名命中
    const catLabel = CATEGORIES[template.category]
    if (catLabel && q.includes(catLabel)) {
      score += 2
      hits.push(catLabel)
    }
    if (score > 0) scored.push({ template, score, hits })
  }

  return scored.sort((a, b) => b.score - a.score)
}

/**
 * 把命中结果排成人类可读的建议。
 * @param {{ template: Template, score: number, hits: string[] }[]} results
 * @param {number} [limit]
 */
export function format(results, limit = 3) {
  if (results.length === 0) {
    return '提示词库里没有匹配项。可以换成更具体的动作或场景词，例如「煎」「切开」「走路」「夜景」。'
  }
  const lines = []
  for (const { template, hits } of results.slice(0, limit)) {
    lines.push(
      `【${template.id}】${template.summary}\n`
      + `  类别：${CATEGORIES[template.category]}　命中：${hits.join('、')}\n`
      + `  运镜：${template.camera}\n`
      + `  光线：${template.light}\n`
      + `  运动强度：${template.motion}\n`
      + `  提示词：${template.prompt}`,
    )
  }
  return lines.join('\n\n')
}

/** 按 id 精确取一条。 */
export function byId(id) {
  return TEMPLATES.find((t) => t.id === id)
}
