import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const SCENE_SCHEMA_VERSION = '1.0.0' as const;
export const CATALOG_SCHEMA_VERSION = '1.0.0' as const;

export const PhysicalUnitSchema = z.enum(['mm', 'cm', 'in', 'px']);
export type PhysicalUnit = z.infer<typeof PhysicalUnitSchema>;

const SAFE_COLOR_RE =
  /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|none|transparent|currentcolor|rgba?\(\s*\d+(?:\.\d+)?%?\s*[,\s]\s*\d+(?:\.\d+)?%?\s*[,\s]\s*\d+(?:\.\d+)?%?(?:\s*[,/]\s*\d+(?:\.\d+)?%?)?\s*\)|hsla?\(\s*-?\d+(?:\.\d+)?(?:deg)?\s*[,\s]\s*\d+(?:\.\d+)?%\s*[,\s]\s*\d+(?:\.\d+)?%(?:\s*[,/]\s*\d+(?:\.\d+)?%?)?\s*\)|[a-z]{3,20})$/i;

export const SafeColorSchema = z
  .string()
  .trim()
  .max(64)
  .refine((v) => SAFE_COLOR_RE.test(v), { message: 'Invalid or unsafe color value' });

export const LicenseIdSchema = z.string().min(1);

export const SourceIdSchema = z.enum([
  'bioicons',
  'servier',
  'bioart',
  'scidraw',
  'biodraws',
  'reactome',
  'phylopic',
  'chembl',
  'lab-equipment',
  'labicons',
  'wikimedia-sci',
  'healthicons',
  'colony-care',
  'sbol',
  'ghs-safety',
  'scisvg',
  'protein-imager',
  'user-upload',
  'adversarial-fixture'
]);
export type SourceId = z.infer<typeof SourceIdSchema>;

export const AssetManifestEntrySchema = z.object({
  assetId: z.string().min(1),
  hash: z.string().min(1),
  title: z.string().min(1),
  source: z.string().min(1),
  author: z.string().min(1),
  license: LicenseIdSchema,
  sourceUrl: z.string().url(),
  shareAlike: z.boolean().optional(),
  citationDoi: z.string().optional(),
  attributionText: z.string().optional()
});
export type AssetManifestEntry = z.infer<typeof AssetManifestEntrySchema>;

export const ViewBoxSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive()
});
export type ViewBox = z.infer<typeof ViewBoxSchema>;

export const CustomAnchorPointSchema = z.object({
  id: z.string().min(1).max(64),
  relX: z.number().finite(),
  relY: z.number().finite(),
  label: z.string().max(48).optional()
});
export type CustomAnchorPoint = z.infer<typeof CustomAnchorPointSchema>;

export const BaseNodeSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  parentId: z.string().nullable().default(null),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
  rotation: z.number().finite().default(0),
  scaleX: z.number().finite().default(1),
  scaleY: z.number().finite().default(1),
  flipX: z.boolean().default(false),
  flipY: z.boolean().default(false),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  sizeLocked: z.boolean().optional(),
  opacity: z.number().finite().min(0).max(1).default(1),
  /** Optional user-defined fixed connection points in normalized 0..1 node space. */
  customAnchors: z.array(CustomAnchorPointSchema).optional()
});
export type BaseNode = z.infer<typeof BaseNodeSchema>;

export const IconNodeSchema = BaseNodeSchema.extend({
  type: z.literal('icon'),
  assetId: z.string().min(1),
  sourceViewBox: ViewBoxSchema,
  colorOverrides: z.record(z.string().max(64), SafeColorSchema).default({}),
  preserveAspectRatio: z.string().default('xMidYMid meet')
});
export type IconNode = z.infer<typeof IconNodeSchema>;

export const ShapeKindSchema = z.enum(['rect', 'ellipse', 'roundedRect', 'polygon']);
export type ShapeKind = z.infer<typeof ShapeKindSchema>;

export const StrokeStyleSchema = z.enum(['solid', 'dashed']);
export type StrokeStyle = z.infer<typeof StrokeStyleSchema>;

export const ShapeNodeSchema = BaseNodeSchema.extend({
  type: z.literal('shape'),
  shapeKind: ShapeKindSchema,
  fill: SafeColorSchema.default('#e2e8f0'),
  stroke: SafeColorSchema.default('#334155'),
  strokeWidth: z.number().finite().nonnegative().default(1.5),
  strokeStyle: StrokeStyleSchema.default('solid'),
  cornerRadius: z.number().finite().nonnegative().default(8)
});
export type ShapeNode = z.infer<typeof ShapeNodeSchema>;

export const TextRunSchema = z.object({
  text: z.string(),
  script: z.enum(['normal', 'sub', 'super']).default('normal'),
  bold: z.boolean().optional(),
  italic: z.boolean().optional()
});
export type TextRun = z.infer<typeof TextRunSchema>;

export const TextNodeSchema = BaseNodeSchema.extend({
  type: z.literal('text'),
  text: z.string(),
  fontFamily: z.string().min(1).default('SciFigSans, Liberation Sans, Arial, sans-serif'),
  fontSizePt: z.number().finite().positive().default(12),
  fontWeight: z
    .union([
      z.enum(['normal', 'bold']),
      z.enum(['100', '200', '300', '400', '500', '600', '700', '800', '900'])
    ])
    .default('normal'),
  fontStyle: z.enum(['normal', 'italic']).default('normal'),
  fill: SafeColorSchema.default('#0f172a'),
  textAlign: z.enum(['left', 'center', 'right']).default('left'),
  lineHeight: z.number().finite().positive().default(1.2),
  runs: z.array(TextRunSchema).optional()
});
export type TextNode = z.infer<typeof TextNodeSchema>;

export const AnchorSideSchema = z.enum(['top', 'right', 'bottom', 'left', 'center', 'custom']);
export const ConnectorAnchorSchema = z.object({
  nodeId: z.string().nullable(),
  side: AnchorSideSchema.default('center'),
  anchorId: z.string().optional(),
  relX: z.number().finite().default(0.5),
  relY: z.number().finite().default(0.5),
  x: z.number().finite().default(0),
  y: z.number().finite().default(0)
});
export type ConnectorAnchor = z.infer<typeof ConnectorAnchorSchema>;

export const ConnectorMarkerSchema = z.enum(['arrow', 'inhibitT', 'double', 'none']);
export const ConnectorCurveSchema = z.enum(['straight', 'orthogonal', 'bezier']);

export const ConnectorNodeSchema = BaseNodeSchema.extend({
  type: z.literal('connector'),
  sourceAnchor: ConnectorAnchorSchema,
  targetAnchor: ConnectorAnchorSchema,
  curveStyle: ConnectorCurveSchema.default('straight'),
  stroke: SafeColorSchema.default('#0f172a'),
  strokeWidth: z.number().finite().positive().default(1.5),
  strokeStyle: StrokeStyleSchema.default('solid'),
  startMarker: ConnectorMarkerSchema.default('none'),
  endMarker: ConnectorMarkerSchema.default('arrow'),
  controlPoints: z.array(z.object({ x: z.number().finite(), y: z.number().finite() })).default([])
});
export type ConnectorNode = z.infer<typeof ConnectorNodeSchema>;

export const PathBrushNodeSchema = BaseNodeSchema.extend({
  type: z.literal('pathBrush'),
  brushKind: z.enum(['membrane', 'dna', 'rna', 'vessel', 'chain']),
  points: z.array(z.object({ x: z.number().finite(), y: z.number().finite() })).default([]),
  spacing: z.number().finite().positive().default(12),
  stroke: SafeColorSchema.default('#1d4ed8'),
  fill: SafeColorSchema.default('#93c5fd'),
  closed: z.boolean().default(false)
});
export type PathBrushNode = z.infer<typeof PathBrushNodeSchema>;

export const GroupNodeSchema = BaseNodeSchema.extend({
  type: z.literal('group'),
  childIds: z.array(z.string()).default([])
});
export type GroupNode = z.infer<typeof GroupNodeSchema>;

export const ScaleBarNodeSchema = BaseNodeSchema.extend({
  type: z.literal('scaleBar'),
  physicalLength: z.number().finite().positive().default(10),
  unit: z.enum(['nm', 'um', 'mm', 'cm']).default('um'),
  label: z.string().default('10 µm'),
  color: SafeColorSchema.default('#0f172a'),
  thickness: z.number().finite().positive().default(3)
});
export type ScaleBarNode = z.infer<typeof ScaleBarNodeSchema>;

export const SceneNodeSchema = z.discriminatedUnion('type', [
  IconNodeSchema,
  ShapeNodeSchema,
  TextNodeSchema,
  ConnectorNodeSchema,
  PathBrushNodeSchema,
  GroupNodeSchema,
  ScaleBarNodeSchema
]);
export type SceneNode = z.infer<typeof SceneNodeSchema>;

export const PanelSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  locked: z.boolean().default(false),
  backgroundColor: SafeColorSchema.optional()
});
export type Panel = z.infer<typeof PanelSchema>;

export const GridSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  spacing: z.number().finite().positive().default(10),
  snap: z.boolean().default(false),
  color: SafeColorSchema.default('#e2e8f0')
});

export const DocumentMetaSchema = z.object({
  title: z.string().min(1),
  unit: PhysicalUnitSchema,
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  dpi: z.number().finite().positive().default(300),
  backgroundColor: SafeColorSchema.default('#ffffff'),
  grid: GridSettingsSchema.default({
    enabled: true,
    spacing: 10,
    snap: false,
    color: '#e2e8f0'
  })
});
export type DocumentMeta = z.infer<typeof DocumentMetaSchema>;

export const AnnotationSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  text: z.string().default(''),
  author: z.string().default('Local'),
  color: SafeColorSchema.default('#f59e0b'),
  resolved: z.boolean().default(false),
  createdAt: z.string()
});
export type Annotation = z.infer<typeof AnnotationSchema>;

export const SceneGraphSchema = z.object({
  schemaVersion: z.literal(SCENE_SCHEMA_VERSION),
  document: DocumentMetaSchema,
  panels: z.array(PanelSchema).default([]),
  nodes: z.record(z.string(), SceneNodeSchema).default({}),
  nodeOrder: z.array(z.string()).default([]),
  assetsManifest: z.record(z.string(), AssetManifestEntrySchema).default({}),
  annotations: z.array(AnnotationSchema).default([])
});
export type SceneGraph = z.infer<typeof SceneGraphSchema>;

export const CatalogItemSchema = z.object({
  id: z.string().min(1),
  hash: z.string().min(1),
  titleEn: z.string().min(1),
  titlePt: z.string().min(1),
  tagsEn: z.array(z.string()).default([]),
  tagsPt: z.array(z.string()).default([]),
  categoryPath: z.array(z.string()).min(1),
  thumbnailUrl: z.string().min(1),
  svgUrl: z.string().min(1),
  extractedColors: z.array(z.string()).default([]),
  source: z.string().min(1),
  author: z.string().min(1),
  license: LicenseIdSchema,
  sourceUrl: z.string().url(),
  shareAlike: z.boolean().optional(),
  citationDoi: z.string().optional(),
  viewBox: ViewBoxSchema.optional(),
  format: z.enum(['svg', 'png', '3d-tool']).default('svg'),
  cached: z.boolean().optional()
});
export type CatalogItem = z.infer<typeof CatalogItemSchema>;

export const CatalogIndexSchema = z.object({
  schemaVersion: z.literal(CATALOG_SCHEMA_VERSION),
  generatedAt: z.string().min(1),
  totalItems: z.number().int().nonnegative(),
  items: z.array(CatalogItemSchema)
});
export type CatalogIndex = z.infer<typeof CatalogIndexSchema>;

export function createEmptyDocument(overrides?: Partial<DocumentMeta>): SceneGraph {
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    document: {
      title: 'Sem título',
      unit: 'mm',
      width: 180,
      height: 110,
      dpi: 300,
      backgroundColor: '#ffffff',
      grid: {
        enabled: true,
        spacing: 10,
        snap: false,
        color: '#e2e8f0'
      },
      ...overrides
    },
    panels: [],
    nodes: {},
    nodeOrder: [],
    assetsManifest: {},
    annotations: []
  };
}

export function validateSceneGraph(input: unknown): SceneGraph {
  return SceneGraphSchema.parse(input);
}

export function validateCatalogItem(input: unknown): CatalogItem {
  return CatalogItemSchema.parse(input);
}

export function validateCatalogIndex(input: unknown): CatalogIndex {
  return CatalogIndexSchema.parse(input);
}

export function exportSceneGraphJsonSchema(): Record<string, unknown> {
  return zodToJsonSchema(SceneGraphSchema, {
    name: 'SciFigSceneGraphV1',
    $refStrategy: 'none'
  }) as Record<string, unknown>;
}

export function exportCatalogJsonSchema(): Record<string, unknown> {
  return zodToJsonSchema(CatalogIndexSchema, {
    name: 'SciFigCatalogV1',
    $refStrategy: 'none'
  }) as Record<string, unknown>;
}
