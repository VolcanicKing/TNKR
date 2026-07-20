const MARK1_FEATURES = {
  helmet_shell: [
    { name: 'Crown joint', description: 'A practical-helmet seam joined the two fiberglass shell halves across the crown.' },
    { name: 'Rear enclosure', description: 'The deeper rear bucket protects the back of the head while the faceplate forms the separate forward section.' },
    { name: 'Hinge cue', description: 'The production shell used a crown hinge; the exterior cue is relevant, while its hidden magnets and leather restraints are prop construction rather than exposed armor parts.' }
  ],
  neck_guard_collar: [
    { name: 'Throat transition', description: 'The short central guard closes part of the gap between the helmet and chest armor.' },
    { name: 'Mobility gap', description: 'Open space around the collar edge is necessary for head movement and exposes the suit’s flexible underlayer.' },
    { name: 'Tabs and shoulder bosses', description: 'Small collar-side tabs and rounded shoulder attachment forms provide visible retention cues without implying an undocumented locking mechanism.' }
  ],
  left_upper_chest_plate: [
    { name: 'Center seam', description: 'The wearer-left plate terminates at the irregular central join instead of forming one smooth breastplate.' },
    { name: 'Riveted perimeter', description: 'Exposed fasteners make the improvised plate attachment legible from the front.' }
  ],
  right_upper_chest_plate: [
    { name: 'Uneven silhouette', description: 'Its contour is not a mirror copy of the left plate, a useful cue to the suit’s hand-built construction.' },
    { name: 'Shoulder clearance', description: 'The outer edge stops short of the pauldron so the arm can lift independently.' }
  ],
  arc_reactor_lens: [
    { name: 'Luminous face', description: 'The bright circular surface is the visible front layer of the chest power assembly.' },
    { name: 'Layered separation', description: 'In the exploded view the lens moves ahead of its bezel, clarifying that the glow and its retaining hardware are distinct.' }
  ],
  arc_reactor_mounting_ring: [
    { name: 'Retaining surround', description: 'The rough metal ring frames the reactor face and carries visible tabs and fasteners.' },
    { name: 'Chest interface', description: 'Its position bridges the round power unit and the irregular surrounding scrap plates.' }
  ],
  left_lower_chest_plate: [
    { name: 'Overlapping edge', description: 'The smaller wearer-left sheet overlaps neighboring armor rather than continuing the upper chest as one shell.' },
    { name: 'Reactor clearance', description: 'Its inner edge is cut around the central circular reactor assembly.' }
  ],
  right_lower_chest_plate: [
    { name: 'Patchwork closure', description: 'This plate closes the wearer-right gap between the reactor surround and abdomen using an uneven outline.' },
    { name: 'Independent layer', description: 'Visible seams show that it is mounted separately from both the upper chest and lower abdomen.' }
  ],
  central_lower_abdomen_plate: [
    { name: 'Curved coverage', description: 'The plate follows the upper abdomen instead of using the flatter geometry of the chest.' },
    { name: 'Overlap zone', description: 'Its upper edge nests under the reactor area while its lower edge approaches the waist frame.' }
  ],
  upper_back_plate_frame: [
    { name: 'Reduced rear armor', description: 'The open frame and sparse plating contrast with the heavier front, matching the documented forward-assault design intent.' },
    { name: 'Shoulder bridge', description: 'The upper structure ties the rear frame into both shoulder regions while leaving equipment exposed.' }
  ],
  rear_mechanical_assembly: [
    { name: 'Mixed housings', description: 'Box forms, brackets, cylinder-like pieces, and pulley-like shapes make this a cluster rather than one confirmed device.' },
    { name: 'Do not over-identify', description: 'A drive-motor cable appears in production schematics, but the visible cluster is not documented as a single motor.' }
  ],
  rear_hoses_cabling_conduits: [
    { name: 'Vertical ribbed runs', description: 'Two prominent flexible paths descend along the back among smaller crossing lines.' },
    { name: 'Unconfirmed services', description: 'The model shows the routes clearly, but it cannot establish whether each carries power, control, air, or fuel.' },
    { name: 'Simplified retention', description: 'The major routes and anchors are modeled, but generic extra clamps are omitted because reliable references do not establish their exact placement.' }
  ],
  torso_harness_straps: [
    { name: 'Flexible retention', description: 'Straps and leather-like layers sit beneath the rigid steel-colored plates and accommodate a human wearer.' },
    { name: 'Static core', description: 'The continuous underlayer remains near the body during explosion so the assembly does not become disconnected leather fragments.' }
  ],
  right_shoulder_pauldron: [
    { name: 'Domed shell', description: 'The convex cap deflects around the shoulder instead of locking it inside a box.' },
    { name: 'Joint clearance', description: 'A visible gap separates the pauldron from the upper-arm bands and preserves articulation.' },
    { name: 'Retention forms', description: 'Circular bosses, bands, and bracket-like forms show where the cap meets the shoulder assembly without exposing a speculative internal bearing.' }
  ],
  right_upper_arm_armor_braces: [
    { name: 'Layered bands', description: 'Short plates and circumferential braces distribute coverage between shoulder and elbow.' },
    { name: 'Open inner arm', description: 'The assembly does not form a sealed sleeve; flexible material remains exposed between hard sections.' }
  ],
  right_elbow_pivot: [
    { name: 'Circular pivot cue', description: 'The round joint hardware marks the main bend axis between the upper arm and forearm.' },
    { name: 'Exposed linkage', description: 'Brackets remain visible around the hinge, emphasizing the Mark I’s external mechanics.' },
    { name: 'Grouped hinge hardware', description: 'The visible hub and brace geometry stay together as one elbow assembly; an unseen pin or bearing is not invented as a separate part.' }
  ],
  right_forearm_chassis: [
    { name: 'Load-carrying frame', description: 'The chassis is the central forearm structure; the nozzle, cylinder line, and glove are treated as attached subsystems.' },
    { name: 'Weapon-side asymmetry', description: 'This arm carries a long forward barrel not mirrored on the wearer-left forearm.' }
  ],
  right_flamethrower_barrel: [
    { name: 'Forward nozzle', description: 'The long tube projects beyond the hand to direct the documented flame weapon away from the wearer.' },
    { name: 'Late-stage separation', description: 'It stays with the forearm at low explosion values, then moves slightly outward to reveal its mounting relationship.' }
  ],
  right_forearm_cylinder_line: [
    { name: 'Tan cylinder', description: 'The cylindrical vessel is visually distinct from the dark chassis and long nozzle.' },
    { name: 'Attached line', description: 'A routed line associates the vessel with nearby forearm hardware, but the model cannot prove what it carries.' },
    { name: 'Twin clamp bands', description: 'Two modeled bands retain the cylinder against the forearm mount; they remain part of this grouped supply-hardware component.' }
  ],
  right_armored_glove: [
    { name: 'Segmented fingers', description: 'Small rigid sections preserve grasping better than a one-piece metal mitten.' },
    { name: 'Wrist interface', description: 'The glove begins below the weapon chassis, leaving a narrow articulation zone at the wrist.' }
  ],
  left_shoulder_pauldron: [
    { name: 'Counterpart, not duplicate', description: 'The wearer-left cap serves the same protective region as the right but differs in nearby attachments and silhouette.' },
    { name: 'Exposed seam', description: 'The gap below the cap separates shoulder protection from upper-arm movement.' },
    { name: 'Boss and band retention', description: 'Rounded shoulder hardware and upper-arm bands provide the visible attachment language while remaining grouped with their host assemblies.' }
  ],
  left_upper_arm_armor_braces: [
    { name: 'Retaining bands', description: 'Visible bands and plates step down the arm rather than forming a continuous cylindrical shell.' },
    { name: 'Forearm-box transition', description: 'The lower end approaches the exposed elbow before the much larger box-like forearm assembly begins.' }
  ],
  left_elbow_pivot: [
    { name: 'Visible bend axis', description: 'Circular and bracket-like forms define the elbow articulation point.' },
    { name: 'Asymmetric surroundings', description: 'Unlike the weapon-side elbow, this joint leads into the wearer-left rectangular forearm housing.' },
    { name: 'External hinge group', description: 'The rounded hub and surrounding brackets are modeled together; no undocumented internal pin is exposed or added.' }
  ],
  left_forearm_chassis: [
    { name: 'Underlying frame', description: 'The chassis connects elbow, exterior box, and glove without assigning a speculative internal mechanism.' },
    { name: 'Open construction', description: 'Gaps around the frame expose smaller hardware and the flexible layer beneath.' }
  ],
  left_forearm_box_housing: [
    { name: 'Rectangular casing', description: 'A large green-gray box dominates the wearer-left forearm and has no visual twin on the right.' },
    { name: 'Unknown purpose', description: 'No reviewed authoritative source identifies its contents, so “housing” is intentionally descriptive.' },
    { name: 'Chassis mount', description: 'Modeled bracket-like attachment forms connect the box to the forearm frame; their visible role is retained without naming an internal device.' }
  ],
  left_armored_glove: [
    { name: 'Articulated hand', description: 'Segmented coverings follow the fingers beneath the large forearm housing.' },
    { name: 'Distal separation', description: 'Its explosion path continues outward and down from the arm to clarify the elbow-to-hand chain.' }
  ],
  waist_belt_frame: [
    { name: 'Torso–pelvis bridge', description: 'The circular band and brackets form the transition between the relatively rigid torso and leg assemblies.' },
    { name: 'Rotation allowance', description: 'Segmented hardware around the waist suggests clearance for turning rather than a single closed cylinder.' },
    { name: 'Hip-side pivots', description: 'Circular side hardware and the beginnings of the long hip rails mark the handoff from the waist group to each leg assembly.' }
  ],
  upper_pelvic_plate: [
    { name: 'Upper overlap', description: 'This documented codpiece section sits above and partly in front of the lower pelvic plate.' },
    { name: 'Central protection', description: 'Its placement protects the front midline while the hip linkages remain separate at each side.' }
  ],
  lower_pelvic_plate: [
    { name: 'Lower overlap', description: 'The lower documented section continues protection downward without being fused to the upper plate.' },
    { name: 'Leg clearance', description: 'Its tapered lower boundary leaves space for the thighs to move independently.' }
  ],
  right_hip_plate_linkage: [
    { name: 'Side rail', description: 'A long lateral element visually connects the waist region toward the wearer-right thigh.' },
    { name: 'Unconfirmed mechanism', description: 'Its shape suggests linkage or support hardware, but its precise mechanical task is undocumented.' }
  ],
  left_hip_plate_linkage: [
    { name: 'Asymmetric side hardware', description: 'The wearer-left bracket and rail do not exactly mirror the opposite hip.' },
    { name: 'Leg-group motion', description: 'It follows the wearer-left leg during macro explosion to preserve its visible attachment context.' }
  ],
  right_thigh_armor: [
    { name: 'Broad sheet shell', description: 'A large irregular plate covers the front and outer upper leg with exposed edge fasteners.' },
    { name: 'Open rear coverage', description: 'The back is less continuously enclosed, preserving movement and exposing the underlying suit.' }
  ],
  right_knee_pivot_cap: [
    { name: 'Capped joint', description: 'A prominent round cap visually centers the wearer-right knee articulation.' },
    { name: 'Assembly boundary', description: 'The pivot separates the thigh shell from the shorter lower-leg armor in the exploded hierarchy.' },
    { name: 'Hub and link bars', description: 'Side pivot forms and external longitudinal links are already modeled and remain attached to the knee/lower-leg chain.' }
  ],
  right_lower_leg_armor_brace: [
    { name: 'Short lower shell', description: 'This side uses a shorter and more open plate arrangement than the tall wearer-left shin greave.' },
    { name: 'Ankle transition', description: 'Exposed bracing narrows toward the boot while leaving room for the ankle to flex.' }
  ],
  right_boot_footplate: [
    { name: 'Armored sole structure', description: 'The heavy foot assembly spreads the suit’s load into a broad ground-contact area.' },
    { name: 'Propulsion caution', description: 'The Mark I briefly launches, but the exact boot thrust plumbing should not be inferred from this exterior model.' }
  ],
  left_thigh_armor: [
    { name: 'Curved shell', description: 'The wearer-left plate follows a different contour and coverage pattern from the broad right thigh armor.' },
    { name: 'Exposed attachment', description: 'Visible side hardware connects the plate toward the hip and knee without hiding the flexible core.' }
  ],
  left_knee_pivot: [
    { name: 'More exposed hinge', description: 'The wearer-left knee shows less of a cap and more open linkage than the right.' },
    { name: 'Greave connection', description: 'It forms the clear transition from the upper-leg shell into the tall shin assembly.' },
    { name: 'Side hub and bracket', description: 'The exposed side pivot and surrounding linkage are grouped here instead of being mislabeled as separate fictional mechanisms.' }
  ],
  left_shin_greave_ankle_linkage: [
    { name: 'Tall forward greave', description: 'A long plate protects the front of the shin and is the clearest lower-leg asymmetry in the suit.' },
    { name: 'Rear service hardware', description: 'Cables, brackets, and an exposed ankle transition remain visible behind and beside the main plate.' }
  ],
  left_boot_footplate: [
    { name: 'Distinct foot geometry', description: 'The wearer-left boot belongs to the taller greave assembly and is not a mirrored copy of the right.' },
    { name: 'Ground interface', description: 'Its broad lower plate supports the suit while the ankle linkage above preserves limited articulation.' }
  ]
}

const MARK1_SOURCE_IDS = {
  helmet_shell: ['production-helmet', 'marvel-design'],
  faceplate: ['production-helmet', 'marvel-design'],
  neck_guard_collar: ['marvel-design', 'tamashii'],
  left_upper_chest_plate: ['production-chest', 'marvel-design'],
  right_upper_chest_plate: ['production-chest', 'marvel-design'],
  arc_reactor_lens: ['marvel-design'],
  arc_reactor_mounting_ring: ['marvel-design', 'tamashii'],
  left_lower_chest_plate: ['production-chest', 'marvel-design'],
  right_lower_chest_plate: ['production-chest', 'marvel-design'],
  central_lower_abdomen_plate: ['armor-pieces', 'marvel-design'],
  upper_back_plate_frame: ['production-notes', 'marvel-design'],
  rear_mechanical_assembly: ['production-schematics', 'marvel-design'],
  rear_hoses_cabling_conduits: ['marvel-design', 'tamashii'],
  torso_harness_straps: ['production-notes', 'marvel-design'],
  right_shoulder_pauldron: ['armor-pieces', 'marvel-design'],
  right_upper_arm_armor_braces: ['marvel-design', 'tamashii'],
  right_elbow_pivot: ['production-schematics', 'marvel-design'],
  right_forearm_chassis: ['production-schematics', 'tamashii'],
  right_flamethrower_barrel: ['production-schematics', 'tamashii', 'marvel-figure'],
  right_forearm_cylinder_line: ['tamashii', 'marvel-design'],
  right_armored_glove: ['marvel-design', 'tamashii'],
  left_shoulder_pauldron: ['armor-pieces', 'marvel-design'],
  left_upper_arm_armor_braces: ['marvel-design', 'tamashii'],
  left_elbow_pivot: ['production-schematics', 'marvel-design'],
  left_forearm_chassis: ['marvel-design', 'tamashii'],
  left_forearm_box_housing: ['marvel-design', 'tamashii'],
  left_armored_glove: ['marvel-design', 'tamashii'],
  waist_belt_frame: ['marvel-design', 'tamashii'],
  upper_pelvic_plate: ['armor-pieces', 'marvel-design'],
  lower_pelvic_plate: ['armor-pieces', 'marvel-design'],
  right_hip_plate_linkage: ['marvel-design', 'tamashii'],
  left_hip_plate_linkage: ['marvel-design', 'tamashii'],
  right_thigh_armor: ['marvel-design', 'tamashii'],
  right_knee_pivot_cap: ['marvel-design', 'tamashii'],
  right_lower_leg_armor_brace: ['marvel-design', 'tamashii'],
  right_boot_footplate: ['armor-pieces', 'marvel-figure'],
  left_thigh_armor: ['marvel-design', 'tamashii'],
  left_knee_pivot: ['marvel-design', 'tamashii'],
  left_shin_greave_ankle_linkage: ['marvel-design', 'tamashii'],
  left_boot_footplate: ['armor-pieces', 'marvel-figure']
}

const mark1Part = (id, index, category, name, description, evidence, options = {}) => ({
  id,
  index: String(index).padStart(2, '0'),
  category,
  name,
  description,
  evidence,
  features: MARK1_FEATURES[id] || [],
  sourceIds: MARK1_SOURCE_IDS[id] || [],
  meshPrefixes: [`${id}__`],
  ...options
})

export const systems = {
  table: {
    id: 'table',
    index: '01',
    name: 'Four-Leg Apron Table',
    shortName: 'Table',
    category: 'Furniture anatomy',
    description: 'A timber tabletop carried by four legs, a rectangular apron frame, and visible steel connection hardware.',
    viewerNote: 'The steel brackets, screws, and figure-eight fasteners are inferred reconstructions sized to the measured timber. The source model contained no joinery; unrelated floor staging was removed from this prepared table asset.',
    modelPath: '/models/table.glb',
    viewDirection: { x: 1, y: 0.72, z: 1 },
    lighting: {
      exposure: 0.78,
      environmentIntensity: 0.55,
      hemisphereIntensity: 0.38,
      keyIntensity: 1.25,
      rimIntensity: 0.3
    },
    parts: [
      {
        id: 'table-top',
        index: '01',
        category: 'Surface',
        name: 'Table top',
        description: 'The 1800 × 900 × 30 mm load-bearing surface. Its broad solid-wood form needs a connection that holds it down while still accommodating seasonal movement.',
        evidence: 'observed',
        meshNames: ['Table_Top'],
        features: [
          { name: 'Measured envelope', description: 'The source geometry is approximately 1.8 m long, 0.9 m wide, and 30 mm thick.' },
          { name: 'Movement-aware mounting', description: 'The reconstructed figure-eight fasteners pivot instead of locking the broad top rigidly across the grain.' }
        ]
      },
      {
        id: 'legs',
        index: '02',
        category: 'Support',
        name: 'Legs',
        description: 'Four 80 × 80 × 740 mm vertical supports carry the tabletop load to the floor. Each leg meets both a long and short apron at its upper inside corner.',
        evidence: 'observed',
        meshNames: ['Table_Leg_1', 'Table_Leg_2', 'Table_Leg_3', 'Table_Leg_4']
      },
      {
        id: 'long-aprons',
        index: '03',
        category: 'Frame',
        name: 'Long aprons',
        description: 'The two 70 × 30 mm rails run between the leg pairs along the table length. They resist longitudinal racking and provide two bracketed joints at each side.',
        evidence: 'observed',
        meshNames: ['Table_Long_Apron_1', 'Table_Long_Apron_2']
      },
      {
        id: 'short-aprons',
        index: '04',
        category: 'Frame',
        name: 'Short aprons',
        description: 'The two end rails connect each leg pair across the table width and close the rectangular frame. Their top edges also carry the six reconstructed tabletop fasteners.',
        evidence: 'observed',
        meshNames: ['Table_Short_Apron_1', 'Table_Short_Apron_2']
      },
      {
        id: 'leg-apron-brackets',
        index: '05',
        category: 'Joinery',
        name: 'Steel corner brackets',
        description: 'Eight interior 90° angle brackets bridge the two apron-to-leg joints at every corner. Their paired flanges resist joint separation without inventing hidden mortises.',
        evidence: 'reconstructed',
        note: 'Inferred surface-mount solution · eight 1.5 mm zinc-steel angles',
        meshPrefixes: ['Table_Leg_Apron_Bracket_'],
        features: [
          { name: 'Two per corner', description: 'One bracket joins the long apron to the leg and a second joins the short apron to the same leg.' },
          { name: 'Measured fit', description: 'Each 44 mm-high bracket fits entirely within the observed 70 mm apron depth.' },
          { name: 'Interior mounting', description: 'The hardware remains mostly hidden when assembled but becomes legible from beneath and in exploded view.' }
        ]
      },
      {
        id: 'bracket-screws',
        index: '06',
        category: 'Joinery',
        name: 'Bracket wood screws',
        description: 'Thirty-two countersunk #6 × 16 mm wood screws clamp the bracket flanges to the aprons and legs. Four screws serve each angle bracket.',
        evidence: 'reconstructed',
        note: 'Inferred fastener size · shanks remain within the measured timber thickness',
        meshPrefixes: ['Table_Bracket_Screw_'],
        features: [
          { name: 'Four per bracket', description: 'Two screws enter the apron and two enter the adjacent leg, making the load path visible.' },
          { name: 'Modeled threads', description: 'Each fastener includes a tapered countersunk head, cross recess, shank, and simplified thread rings.' }
        ]
      },
      {
        id: 'tabletop-fasteners',
        index: '07',
        category: 'Joinery',
        name: 'Figure-eight tabletop fasteners',
        description: 'Six zinc-steel figure-eight plates connect the short aprons to the tabletop underside. Their two lobes can pivot as the broad wooden top expands or contracts.',
        evidence: 'reconstructed',
        note: 'Commercial-scale reconstruction · six connectors at approximately 250 mm spacing',
        meshPrefixes: ['Table_Figure_Eight_Fastener_'],
        sourceIds: ['rockler-figure-eight', 'wood-tabletop-attachments'],
        features: [
          { name: 'Opposed countersinks', description: 'One lobe faces the apron while the other faces the tabletop so the two screws enter opposite pieces.' },
          { name: 'True-scale outline', description: 'Each plate is modeled at approximately 30.2 × 17.5 × 2.8 mm with two open screw holes.' },
          { name: 'Seasonal movement', description: 'The plate can rotate slightly in its shallow apron recess, reducing the risk of a rigid cross-grain attachment splitting the top.' }
        ]
      },
      {
        id: 'tabletop-fastener-screws',
        index: '08',
        category: 'Joinery',
        name: 'Tabletop fastener screws',
        description: 'Twelve #6 × 5/8 in countersunk screws complete the tabletop connection: six point down into the end aprons and six point up into the tabletop.',
        evidence: 'reconstructed',
        note: 'Opposing directions are preserved in the model and separated during explosion',
        meshPrefixes: ['Table_Figure_Eight_Screw_'],
        sourceIds: ['rockler-figure-eight'],
        features: [
          { name: 'Two per connector', description: 'The apron-side screw anchors the pivot; the opposing screw secures the tabletop underside.' },
          { name: 'Exploded sequence', description: 'The two screw directions separate into distinct layers so their receiving pieces remain understandable.' }
        ]
      }
    ],
    expandConfig: {
      Table_Top: { y: 1.2 },
      Table_Leg_1: { z: 0.9, y: -0.2 },
      Table_Leg_2: { z: -0.9, y: -0.2 },
      Table_Leg_3: { z: -0.9, y: -0.2 },
      Table_Leg_4: { z: 0.9, y: -0.2 },
      Table_Long_Apron_1: { x: 0.85, y: 0.35 },
      Table_Long_Apron_2: { x: -0.85, y: 0.35 },
      Table_Short_Apron_1: { z: 0.85, y: 0.35 },
      Table_Short_Apron_2: { z: -0.85, y: 0.35 }
    },
    references: [
      { id: 'rockler-figure-eight', label: 'Rockler figure-eight fastener dimensions', url: 'https://www.rockler.com/desk-top-fasteners' },
      { id: 'wood-tabletop-attachments', label: 'WOOD — four ways to attach tabletops', url: 'https://www.woodmagazine.com/woodworking-how-to/joinery/4-ways-to-attach-tabletops' }
    ]
  },

  mark1: {
    id: 'mark1',
    index: '02',
    name: 'Iron Man Mark I',
    shortName: 'Mark I',
    category: 'Improvised powered armor',
    description: 'An improvised escape suit assembled from Stark weapons, military surplus, and workshop hardware. Left and right are always wearer-relative.',
    viewerNote: 'The fragmented original leather panels are retained as build-time fit, material, and UV-density references—not as a second visible layer. One continuous faceless under-suit now follows their broad garment silhouette, uses the identical first_protection_leather material at source-matched texel density, and sits only 0.006 model units proud of the fitted surface. It completes the head and neck, torso, pelvis and seat, full sleeves and posed five-finger hands, both legs, ankles, and closed work shoes while all 40 armor and mechanical components remain separately inspectable.',
    modelPath: '/models/iron-man-mark-1.glb',
    backgroundColor: '#1b1a18',
    viewDirection: { x: 0.8, y: 0.18, z: 1.6 },
    lighting: {
      exposure: 0.86,
      environmentIntensity: 0.85,
      hemisphereIntensity: 1.25,
      explodedHemisphereBoost: 0.2,
      keyIntensity: 1.35,
      rimIntensity: 0.85
    },
    materialTuning: {
      first_protection_leather: {
        roughness: 0.72,
        metalness: 0,
        normalScale: [0.55, 0.55]
      }
    },
    parts: [
      mark1Part('helmet_shell', 1, 'Head', 'Helmet Crown & Rear Shell', 'The rounded bucket enclosing the crown and rear of the head. The production helmet was built as two fiberglass halves joined at the crown; this model’s crown/rear boundary follows its visible topology.', 'DOC', {
        note: 'Documented assembly · topology-defined split'
      }),
      mark1Part('faceplate', 2, 'Head', 'Faceplate', 'The forward protective panel with two rectangular sight openings and three lower breathing ports. The practical prop used magnets and leather stops to control the hinged face section.', 'DOC', {
        features: [
          { name: 'Eye openings', description: 'Two narrow rectangular apertures provide the wearer’s forward sight line.' },
          { name: 'Breathing ports', description: 'Three lower slots are documented on the production helmet; they remain openings in the plate, not separate parts.' },
          { name: 'Practical retention', description: 'The screen-used face section used magnets and leather stops around its hinge; those hidden prop details are explained here, not fabricated as exterior suit hardware.' }
        ]
      }),
      mark1Part('neck_guard_collar', 3, 'Head', 'Neck Guard & Collar', 'The short throat ring and armored transition beneath the helmet. Its placement visibly bridges the head shell and shoulder structure, while its exact fictional load path is undocumented.', 'VIS-H'),

      mark1Part('left_upper_chest_plate', 4, 'Front Torso', 'Left Upper Chest Plate', 'The wearer-left half of the broad, riveted breastplate. Its seam creates a clear model boundary within the intentionally front-heavy armor layout.', 'VIS-H'),
      mark1Part('right_upper_chest_plate', 5, 'Front Torso', 'Right Upper Chest Plate', 'The wearer-right half of the breastplate. The uneven plate shapes reinforce the Mark I’s improvised construction rather than a symmetric production shell.', 'VIS-H'),
      mark1Part('arc_reactor_lens', 6, 'Front Torso', 'Arc Reactor Core', 'The bright circular face of the suit’s chest-centered power source. Stark and Yinsen built a compact generator to power both the chest electromagnet and the armor.', 'DOC'),
      mark1Part('arc_reactor_mounting_ring', 7, 'Front Torso', 'Arc Reactor Bezel', 'The riveted metal surround and mounting tabs around the luminous core. Its form is plainly visible; “bezel” describes the surrounding hardware without assigning an undocumented mechanism.', 'VIS-H'),
      mark1Part('left_lower_chest_plate', 8, 'Front Torso', 'Left Lower Chest Plate', 'An asymmetric overlapping armor section below and wearer-left of the reactor. It helps illustrate how smaller scrap plates close gaps around the central power assembly.', 'VIS-H'),
      mark1Part('right_lower_chest_plate', 9, 'Front Torso', 'Right Lower Chest Plate', 'The uneven wearer-right lower chest section, layered independently from the upper breastplate and reactor surround.', 'VIS-H'),
      mark1Part('central_lower_abdomen_plate', 10, 'Front Torso', 'Lower Abdomen Plate', 'The curved central plate directly below the reactor assembly. An authenticated production armor component is identified by this name.', 'DOC'),

      mark1Part('upper_back_plate_frame', 11, 'Rear Systems', 'Upper Back Plate & Frame', 'The sparse rear shell and supporting frame between the shoulders. Production notes state that the rear was deliberately less armored because the escape plan relied on driving forward.', 'DOC', {
        note: 'Documented design intent · visual boundary'
      }),
      mark1Part('rear_mechanical_assembly', 12, 'Rear Systems', 'Rear Mechanical Assembly', 'A lower-back cluster of housings, pulley-like forms, cylinders, and brackets. Production schematics document a drive-motor cable, but the entire cluster should not be mistaken for one confirmed motor.', 'VIS-M'),
      mark1Part('rear_hoses_cabling_conduits', 13, 'Rear Systems', 'Rear Hoses & Conduits', 'Twin ribbed vertical runs, crossing tubes, and exposed wiring routed around the rear frame. Their paths are visible; the fluid, power, or control role of each line is not documented.', 'VIS-H'),
      mark1Part('torso_harness_straps', 14, 'Rear Systems', 'Torso Harness & Straps', 'Brown and black straps plus flexible layers beneath the rigid shells. They visually retain the armor around the wearer while allowing the practical costume to be assembled in sections.', 'VIS-H'),

      mark1Part('right_shoulder_pauldron', 15, 'Right Arm', 'Right Shoulder Pauldron', 'The domed wearer-right shoulder plate protects the joint while leaving the arm free to pivot. “Shoulder plate” is also the name used for an authenticated production piece.', 'DOC', {
        note: 'Documented part type · wearer-right identification'
      }),
      mark1Part('right_upper_arm_armor_braces', 16, 'Right Arm', 'Right Upper-Arm Armor', 'Layered plates, bands, and local braces between the pauldron and elbow. The overlapping construction leaves deliberate gaps for movement.', 'VIS-H'),
      mark1Part('right_elbow_pivot', 17, 'Right Arm', 'Right Elbow Pivot', 'The circular hinge and exposed linkage at the wearer-right elbow. Schematics document suit hinges generally; this boundary follows the visible joint hardware.', 'VIS-H'),
      mark1Part('right_forearm_chassis', 18, 'Right Arm', 'Right Forearm Chassis', 'The main structural frame carrying the wearer-right weapon hardware, cylinder, protective shell, and glove connection.', 'VIS-H'),
      mark1Part('right_flamethrower_barrel', 19, 'Right Arm', 'Right Flamethrower', 'The long barrel and nozzle mounted to the wearer-right forearm. Production schematics and Marvel’s licensed references both identify a flamethrower on this side.', 'DOC'),
      mark1Part('right_forearm_cylinder_line', 20, 'Right Arm', 'Right Forearm Cylinder & Line', 'The tan cylinder and attached line beside the flamethrower. Its location suggests supply hardware, but neither its contents nor exact routing is established by the reviewed sources.', 'VIS-M'),
      mark1Part('right_armored_glove', 21, 'Right Arm', 'Right Armored Glove', 'The segmented wearer-right hand covering below the forearm chassis. Small articulated plates preserve grip and finger movement better than a single rigid shell.', 'VIS-H'),

      mark1Part('left_shoulder_pauldron', 22, 'Left Arm', 'Left Shoulder Pauldron', 'The domed wearer-left shoulder plate. It echoes the opposite pauldron but retains the suit’s visibly hand-built asymmetry.', 'DOC', {
        note: 'Documented part type · wearer-left identification'
      }),
      mark1Part('left_upper_arm_armor_braces', 23, 'Left Arm', 'Left Upper-Arm Armor', 'Layered armor, retaining bands, and braces connecting the wearer-left shoulder assembly to the elbow.', 'VIS-H'),
      mark1Part('left_elbow_pivot', 24, 'Left Arm', 'Left Elbow Pivot', 'The exposed circular hinge and surrounding brackets at the wearer-left elbow. The grouping follows the visible articulation point.', 'VIS-H'),
      mark1Part('left_forearm_chassis', 25, 'Left Arm', 'Left Forearm Chassis', 'The primary wearer-left forearm frame beneath its large exterior housing and above the segmented glove.', 'VIS-H'),
      mark1Part('left_forearm_box_housing', 26, 'Left Arm', 'Left Forearm Box Housing', 'A large green-gray rectangular housing unique to the wearer-left arm. Its function is not identified by the authoritative sources reviewed, so the label stays purely descriptive.', 'VIS-M'),
      mark1Part('left_armored_glove', 27, 'Left Arm', 'Left Armored Glove', 'The segmented wearer-left hand covering attached below the box-like forearm assembly.', 'VIS-H'),

      mark1Part('waist_belt_frame', 28, 'Waist & Pelvis', 'Waist & Belt Frame', 'The circular waist band, brackets, and small housings that bridge the torso shell to the pelvic armor while preserving rotation at the waist.', 'VIS-H'),
      mark1Part('upper_pelvic_plate', 29, 'Waist & Pelvis', 'Upper Pelvic Plate', 'The upper half of the front pelvic guard. Propstore identifies the corresponding production piece as an upper codpiece component.', 'DOC'),
      mark1Part('lower_pelvic_plate', 30, 'Waist & Pelvis', 'Lower Pelvic Plate', 'The lower front pelvic guard overlapping beneath the upper section. It is also documented as a distinct production armor component.', 'DOC'),
      mark1Part('right_hip_plate_linkage', 31, 'Waist & Pelvis', 'Right Hip Plate & Side Linkage', 'The wearer-right hip bracket and long rail-like side element. It visibly follows the leg connection, but its precise mechanical role remains unknown.', 'VIS-M'),
      mark1Part('left_hip_plate_linkage', 32, 'Waist & Pelvis', 'Left Hip Plate & Side Linkage', 'The visibly asymmetric wearer-left counterpart joining the waist area to the upper leg armor.', 'VIS-M'),

      mark1Part('right_thigh_armor', 33, 'Right Leg', 'Right Thigh Armor', 'A large wearer-right sheet-metal shell with an outer flap and exposed fasteners. It protects the upper leg without enclosing the rear as heavily.', 'VIS-H'),
      mark1Part('right_knee_pivot_cap', 34, 'Right Leg', 'Right Knee Pivot & Cap', 'The prominent capped knee joint linking the thigh shell to the lower-leg assembly while defining the leg’s principal bending axis.', 'VIS-H'),
      mark1Part('right_lower_leg_armor_brace', 35, 'Right Leg', 'Right Lower-Leg Armor', 'The shorter wearer-right lower-leg shell, exposed side bracing, and ankle transition. Open gaps preserve joint travel but leave the improvised structure exposed.', 'VIS-H'),
      mark1Part('right_boot_footplate', 36, 'Right Leg', 'Right Boot & Footplate', 'The heavy wearer-right armored foot assembly. A production foot-armor piece and the suit’s brief powered launch are documented; exact propulsion routing through the boot is not.', 'DOC', {
        note: 'Documented part · propulsion details uncertain'
      }),

      mark1Part('left_thigh_armor', 37, 'Left Leg', 'Left Thigh Armor', 'The curved wearer-left upper-leg shell, visibly different in plate shape and coverage from the wearer-right side.', 'VIS-H'),
      mark1Part('left_knee_pivot', 38, 'Left Leg', 'Left Knee Pivot', 'The more exposed wearer-left knee hinge connecting the thigh shell to the tall shin armor.', 'VIS-H'),
      mark1Part('left_shin_greave_ankle_linkage', 39, 'Left Leg', 'Left Shin Greave & Ankle Linkage', 'The tall forward shin plate with visible side structure, rear service hardware, and an exposed transition into the ankle.', 'VIS-H'),
      mark1Part('left_boot_footplate', 40, 'Left Leg', 'Left Boot & Footplate', 'The wearer-left armored foot assembly. Its geometry is visibly distinct from the shorter opposite-side lower-leg and boot structure.', 'DOC', {
        note: 'Documented part type · wearer-left identification'
      })
    ],
    expandConfig: {},
    attribution: {
      label: '3D model by Nathang30 on Sketchfab',
      url: 'https://sketchfab.com/3d-models/iron-man-mark-1-57b18282c1a84c5899fcc7f67762a386',
      licenseLabel: 'CC BY-NC-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      notice: 'Fan-art asset. Prototype use only; commercial use requires separate permission.'
    },
    references: [
      { id: 'marvel-design', label: 'Marvel design interview & concept sheet', url: 'https://www.marvel.com/articles/movies/looking-back-at-bringing-iron-man-to-the-big-screen-for-the-first-time' },
      { id: 'production-notes', label: 'Paramount production notes', url: 'https://www.scifijapan.com/news/iron-man-production-notes' },
      { id: 'production-schematics', label: 'Authenticated production schematics', url: 'https://entertainment.ha.com/itm/animation-art/hero-schematics-of-the-mark-i-helmet-and-suit-designs-from-iron-man/a/997079-1305.s' },
      { id: 'production-helmet', label: 'Authenticated production helmet', url: 'https://entertainment.ha.com/itm/movie-tv-memorabilia/robert-downey-jr-iron-man-production-made-mark-i-suit-helmet-from-iron-man/a/997066-1948.s' },
      { id: 'armor-pieces', label: 'Authenticated production armor pieces', url: 'https://propstore.com/product/iron-man-2008/825-set-of-five-tony-starks-robert-downey-jr-mark-i-armour-components/' },
      { id: 'production-chest', label: 'Authenticated production chest plate', url: 'https://entertainment.ha.com/itm/movie-tv-memorabilia/iron-man-mark-i-armor-chest-plate/a/997062-2546.s' },
      { id: 'tamashii', label: 'Licensed multi-angle reference', url: 'https://tamashiiweb.com/item/13304/?dmode=pc&wovn=en' },
      { id: 'marvel-figure', label: 'Marvel licensed Mark I figure reference', url: 'https://www.marvel.com/articles/gear/new-shfiguarts-iron-mans-mk-1-pre-order' }
    ]
  }
}

export const systemList = Object.values(systems)
