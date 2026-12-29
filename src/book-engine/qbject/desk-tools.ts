import * as THREE from "three";
import { gsap } from "gsap";

const TRAY_WIDTH = 216;
const TRAY_HEIGHT = 824;
const TRAY_THICKNESS = 4;

const PLAQUE_WIDTH = 178;
const PLAQUE_HEIGHT = 128;
const PLAQUE_THICKNESS = 16;
const PLAQUE_GAP = 24;
const PLAQUE_RADIUS = 10;

const SEAL_RADIUS = 43;
const SEAL_THICKNESS = 18;
const SEAL_Y = 340;
const CAPTION_Y = 270;
const DIVIDER_Y = 248;
const FIRST_PLAQUE_Y = 164;

const REST_Z = TRAY_THICKNESS;
const HOVER_Z_OFFSET = 11;
const PRESS_Z_OFFSET = -2;

const MAX_ANISOTROPY = 8;

type ToolEntry = {
	action: DeskToolAction;
	group: THREE.Group;
	hitMesh: THREE.Mesh;
	bodyMaterial: THREE.MeshStandardMaterial;
	faceMaterial: THREE.MeshStandardMaterial;
	faceTexture: THREE.CanvasTexture;
	baseZ: number;
	hoverAmount: number;
};

export default class DeskTools {
	public readonly group: THREE.Group;
	private readonly trayGroup: THREE.Group;
	private readonly itemsGroup: THREE.Group;
	private readonly trayTextures: THREE.Texture[] = [];
	private readonly trayGeometries: THREE.BufferGeometry[] = [];
	private readonly trayMaterials: THREE.Material[] = [];

	private entries: ToolEntry[] = [];
	private hoveredId: string | null = null;
	private anchorX: number;
	private visibility = 0;
	private targetAllowed = false;
	private maxAnisotropy: number;

	constructor(anchorX: number, initialActions: DeskToolAction[] = [], maxAnisotropy = 4) {
		this.anchorX = anchorX;
		this.maxAnisotropy = Math.min(maxAnisotropy || 4, MAX_ANISOTROPY);

		this.group = new THREE.Group();
		this.group.name = "eudorya-desk-tools";
		this.group.position.set(anchorX, 0, 0);
		this.group.visible = false;

		this.trayGroup = new THREE.Group();
		this.itemsGroup = new THREE.Group();
		this.group.add(this.trayGroup, this.itemsGroup);

		this.buildTray();
		this.setActions(initialActions);
	}

	public setAnchorX(anchorX: number): void {
		this.anchorX = anchorX;
		this.applyVisibilityTransform();
	}

	public isVisible(): boolean {
		return this.group.visible && this.visibility > 0.25;
	}

	public setTargetAllowed(allowed: boolean): void {
		this.targetAllowed = allowed;
		if (!allowed) this.setHovered(null);
	}

	public updateVisibility(openFactor: number, dt: number): void {
		const target = this.targetAllowed ? THREE.MathUtils.clamp((openFactor - 0.35) / 0.65, 0, 1) : 0;
		const speed = target > this.visibility ? 4.5 : 7.5;
		const step = 1 - Math.exp(-speed * Math.min(dt, 0.1));
		this.visibility = THREE.MathUtils.lerp(this.visibility, target, step);
		if (Math.abs(this.visibility - target) < 0.002) {
			this.visibility = target;
		}
		this.applyVisibilityTransform();
	}

	public snapVisibility(openFactor: number): void {
		this.visibility = this.targetAllowed ? THREE.MathUtils.clamp((openFactor - 0.35) / 0.65, 0, 1) : 0;
		this.applyVisibilityTransform();
	}

	private applyVisibilityTransform(): void {
		const eased = 1 - Math.pow(1 - this.visibility, 3);
		const isShown = this.visibility > 0.01;
		this.group.visible = isShown;
		if (!isShown) return;

		// Slide smoothly in from the right edge of the desk as the book opens.
		this.group.position.x = this.anchorX + (1 - eased) * 150;
		this.group.position.y = -4;
		this.group.position.z = (1 - eased) * -14;
		const s = 0.94 + eased * 0.06;
		this.group.scale.set(s, s, 0.4 + eased * 0.6);
	}

	private buildTray(): void {
		// Recessed oiled-walnut & dark-leather tray anchoring the interactive brass tokens.
		const outerShape = createRoundedRectShape(TRAY_WIDTH, TRAY_HEIGHT, 14);
		const trayGeometry = new THREE.ExtrudeGeometry(outerShape, {
			depth: TRAY_THICKNESS,
			bevelEnabled: true,
			bevelThickness: 1.5,
			bevelSize: 1.8,
			bevelSegments: 2,
			curveSegments: 8,
		});
		const trayTexture = this.createTrayTexture();
		this.trayTextures.push(trayTexture);

		const trayMaterial = new THREE.MeshStandardMaterial({
			map: trayTexture,
			roughness: 0.78,
			metalness: 0.12,
			emissive: new THREE.Color(0x0a0d0a),
			emissiveIntensity: 0.15,
		});
		const traySideMaterial = new THREE.MeshStandardMaterial({
			color: 0x3b2f1c,
			roughness: 0.46,
			metalness: 0.65,
		});
		const trayMesh = new THREE.Mesh(trayGeometry, [trayMaterial, traySideMaterial]);
		trayMesh.position.z = 0.5;
		trayMesh.receiveShadow = true;
		trayMesh.castShadow = true;
		this.normalizeExtrudeTopUVs(trayGeometry, TRAY_WIDTH, TRAY_HEIGHT);
		this.trayGroup.add(trayMesh);
		this.trayGeometries.push(trayGeometry);
		this.trayMaterials.push(trayMaterial, traySideMaterial);

		// Slim antique brass frame bars along the inner tray edges + divider under the cover seal.
		const brassMaterial = new THREE.MeshStandardMaterial({
			color: 0xa4854d,
			metalness: 0.82,
			roughness: 0.34,
			emissive: new THREE.Color(0x2e210b),
			emissiveIntensity: 0.12,
		});
		this.trayMaterials.push(brassMaterial);

		const rivetGeo = new THREE.CylinderGeometry(3.4, 4.2, 2.8, 12);
		rivetGeo.rotateX(Math.PI / 2);
		this.trayGeometries.push(rivetGeo);
		const insetX = TRAY_WIDTH / 2 - 14;
		const insetY = TRAY_HEIGHT / 2 - 14;
		for (const sx of [-1, 1]) {
			for (const sy of [-1, 1]) {
				const rivet = new THREE.Mesh(rivetGeo, brassMaterial);
				rivet.position.set(sx * insetX, sy * insetY, TRAY_THICKNESS + 2.2);
				rivet.castShadow = true;
				rivet.receiveShadow = true;
				this.trayGroup.add(rivet);
			}
		}

		// Engraved brass divider beneath the top wax seal.
		const dividerGeo = new THREE.BoxGeometry(TRAY_WIDTH - 48, 2, 1.4);
		const divider = new THREE.Mesh(dividerGeo, brassMaterial);
		divider.position.set(0, DIVIDER_Y, TRAY_THICKNESS + 1.8);
		this.trayGroup.add(divider);
		this.trayGeometries.push(dividerGeo);

		const diamondGeo = new THREE.BoxGeometry(7.5, 7.5, 1.8);
		const diamond = new THREE.Mesh(diamondGeo, brassMaterial);
		diamond.rotation.z = Math.PI / 4;
		diamond.position.set(0, DIVIDER_Y, TRAY_THICKNESS + 2.1);
		this.trayGroup.add(diamond);
		this.trayGeometries.push(diamondGeo);

		// Small etched brass caption directly beneath the cover seal.
		const captionCanvas = document.createElement("canvas");
		captionCanvas.width = 256;
		captionCanvas.height = 48;
		const ctx = captionCanvas.getContext("2d");
		if (ctx) {
			ctx.clearRect(0, 0, captionCanvas.width, captionCanvas.height);
			ctx.fillStyle = "#d9be83";
			ctx.font = '700 24px Georgia, "Palatino Linotype", serif';
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			drawSpacedText(ctx, "CAPA", 128, 24, 6);
		}
		const captionTexture = new THREE.CanvasTexture(captionCanvas);
		captionTexture.colorSpace = THREE.SRGBColorSpace;
		captionTexture.anisotropy = this.maxAnisotropy;
		this.trayTextures.push(captionTexture);

		const captionMat = new THREE.MeshBasicMaterial({
			map: captionTexture,
			transparent: true,
			depthWrite: false,
		});
		const captionGeo = new THREE.PlaneGeometry(118, 22);
		const captionMesh = new THREE.Mesh(captionGeo, captionMat);
		captionMesh.position.set(0, CAPTION_Y, TRAY_THICKNESS + 2.2);
		this.trayGroup.add(captionMesh);
		this.trayGeometries.push(captionGeo);
		this.trayMaterials.push(captionMat);
	}

	public setActions(actions: DeskToolAction[]): void {
		const sameLayout =
			actions.length === this.entries.length &&
			actions.every((action, idx) => action.id === this.entries[idx].action.id && (action.variant ?? "default") === (this.entries[idx].action.variant ?? "default"));

		if (sameLayout) {
			actions.forEach((action, idx) => {
				const entry = this.entries[idx];
				const prev = entry.action;
				entry.action = action;
				const needsRedraw =
					prev.label !== action.label ||
					prev.sublabel !== action.sublabel ||
					prev.icon !== action.icon ||
					prev.active !== action.active ||
					prev.variant !== action.variant;
				if (needsRedraw) {
					const nextTexture = action.variant === "seal" ? this.createSealTexture() : this.createPlaqueTexture(action);
					entry.faceTexture.dispose();
					entry.faceTexture = nextTexture;
					entry.faceMaterial.map = nextTexture;
					entry.faceMaterial.emissiveMap = nextTexture;
					entry.faceMaterial.needsUpdate = true;
				}
			});
			return;
		}

		const prevHovered = this.hoveredId;
		this.clearEntries();

		const sealAction = actions.find((action) => action.variant === "seal");
		const plaques = actions.filter((action) => action.variant !== "seal").slice(0, 4);

		if (sealAction) {
			this.entries.push(this.createSealEntry(sealAction));
		}

		plaques.forEach((action, index) => {
			const y = FIRST_PLAQUE_Y - index * (PLAQUE_HEIGHT + PLAQUE_GAP);
			this.entries.push(this.createPlaqueEntry(action, y));
		});

		this.hoveredId = null;
		if (prevHovered && this.entries.some((entry) => entry.action.id === prevHovered)) {
			this.setHovered(prevHovered);
		}
	}

	private createSealEntry(action: DeskToolAction): ToolEntry {
		const entryGroup = new THREE.Group();
		entryGroup.position.set(0, SEAL_Y, REST_Z + 1.5);

		// Beveled dark antique brass medallion base.
		const rimGeo = new THREE.CylinderGeometry(SEAL_RADIUS + 4, SEAL_RADIUS + 6.5, SEAL_THICKNESS, 40);
		rimGeo.rotateX(Math.PI / 2);
		rimGeo.translate(0, 0, SEAL_THICKNESS / 2);

		const bodyMaterial = new THREE.MeshStandardMaterial({
			color: 0xa68548,
			metalness: 0.82,
			roughness: 0.3,
			emissive: new THREE.Color(0x3a260c),
			emissiveIntensity: 0.14,
		});
		const rimMesh = new THREE.Mesh(rimGeo, bodyMaterial);
		rimMesh.castShadow = true;
		rimMesh.receiveShadow = true;
		rimMesh.userData.deskActionId = action.id;
		entryGroup.add(rimMesh);

		// Wax/enamel seal face.
		const faceTexture = this.createSealTexture();
		const faceMaterial = new THREE.MeshStandardMaterial({
			map: faceTexture,
			emissiveMap: faceTexture,
			emissive: new THREE.Color(0xffe1a6),
			emissiveIntensity: 0.34,
			roughness: 0.52,
			metalness: 0.16,
		});
		const faceGeo = new THREE.CircleGeometry(SEAL_RADIUS - 0.5, 40);
		const faceMesh = new THREE.Mesh(faceGeo, faceMaterial);
		faceMesh.position.z = SEAL_THICKNESS + 0.4;
		faceMesh.receiveShadow = true;
		faceMesh.userData.deskActionId = action.id;
		entryGroup.add(faceMesh);

		this.itemsGroup.add(entryGroup);
		return {
			action,
			group: entryGroup,
			hitMesh: rimMesh,
			bodyMaterial,
			faceMaterial,
			faceTexture,
			baseZ: REST_Z + 1.5,
			hoverAmount: 0,
		};
	}

	private createPlaqueEntry(action: DeskToolAction, y: number): ToolEntry {
		const isPrimary = action.variant === "primary";
		const entryGroup = new THREE.Group();
		entryGroup.position.set(0, y, REST_Z + 1.5);

		const bodyShape = createRoundedRectShape(PLAQUE_WIDTH, PLAQUE_HEIGHT, PLAQUE_RADIUS);
		const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
			depth: PLAQUE_THICKNESS,
			bevelEnabled: true,
			bevelThickness: 2.2,
			bevelSize: 2.2,
			bevelSegments: 2,
			curveSegments: 8,
		});

		const bodyMaterial = new THREE.MeshStandardMaterial({
			color: isPrimary ? 0xb89655 : 0x8f7545,
			metalness: 0.78,
			roughness: isPrimary ? 0.28 : 0.36,
			emissive: new THREE.Color(isPrimary ? 0x4b3512 : 0x261c0b),
			emissiveIntensity: isPrimary ? 0.18 : 0.1,
		});
		const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
		bodyMesh.castShadow = true;
		bodyMesh.receiveShadow = true;
		bodyMesh.userData.deskActionId = action.id;
		entryGroup.add(bodyMesh);

		const faceTexture = this.createPlaqueTexture(action);
		const faceMaterial = new THREE.MeshStandardMaterial({
			map: faceTexture,
			emissiveMap: faceTexture,
			emissive: new THREE.Color(isPrimary ? 0xffe4ad : 0xf2dbb0),
			emissiveIntensity: isPrimary ? 0.32 : 0.28,
			roughness: 0.68,
			metalness: 0.14,
		});
		const faceShape = createRoundedRectShape(PLAQUE_WIDTH - 4, PLAQUE_HEIGHT - 4, PLAQUE_RADIUS - 2);
		const faceGeo = new THREE.ShapeGeometry(faceShape, 8);
		this.normalizeShapeUVs(faceGeo, PLAQUE_WIDTH - 4, PLAQUE_HEIGHT - 4);
		const faceMesh = new THREE.Mesh(faceGeo, faceMaterial);
		faceMesh.position.z = PLAQUE_THICKNESS + 2.45;
		faceMesh.receiveShadow = true;
		faceMesh.userData.deskActionId = action.id;
		entryGroup.add(faceMesh);

		this.itemsGroup.add(entryGroup);
		return {
			action,
			group: entryGroup,
			hitMesh: bodyMesh,
			bodyMaterial,
			faceMaterial,
			faceTexture,
			baseZ: REST_Z + 1.5,
			hoverAmount: 0,
		};
	}

	public hitTest(scenePos: THREE.Vector2, camera: THREE.Camera): DeskToolAction | null {
		if (!this.isVisible() || !this.entries.length) return null;
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(scenePos, camera);
		const targets = this.entries.flatMap((entry) => entry.group.children);
		const hits = raycaster.intersectObjects(targets, false);
		if (!hits.length) return null;
		const actionId = hits[0].object.userData.deskActionId as string | undefined;
		if (!actionId) return null;
		return this.entries.find((entry) => entry.action.id === actionId)?.action ?? null;
	}

	public setHovered(actionId: string | null): void {
		if (this.hoveredId === actionId) return;
		this.hoveredId = actionId;
		for (const entry of this.entries) {
			const isHovered = entry.action.id === actionId;
			const isPrimary = entry.action.variant === "primary";
			const isSeal = entry.action.variant === "seal";
			gsap.killTweensOf(entry.group.position);
			gsap.killTweensOf(entry.group.scale);
			gsap.killTweensOf(entry.bodyMaterial);
			gsap.killTweensOf(entry.faceMaterial);

			gsap.to(entry.group.position, {
				z: entry.baseZ + (isHovered ? HOVER_Z_OFFSET : 0),
				duration: isHovered ? 0.22 : 0.26,
				ease: isHovered ? "power2.out" : "power2.inOut",
			});
			gsap.to(entry.group.scale, {
				x: isHovered ? 1.04 : 1,
				y: isHovered ? 1.04 : 1,
				z: 1,
				duration: isHovered ? 0.22 : 0.26,
				ease: isHovered ? "power2.out" : "power2.inOut",
			});
			gsap.to(entry.bodyMaterial, {
				emissiveIntensity: isHovered ? (isPrimary ? 0.52 : isSeal ? 0.44 : 0.36) : isPrimary ? 0.18 : isSeal ? 0.14 : 0.1,
				duration: 0.2,
				ease: "power2.out",
			});
			gsap.to(entry.faceMaterial, {
				emissiveIntensity: isHovered ? (isPrimary ? 0.54 : isSeal ? 0.52 : 0.44) : isPrimary ? 0.32 : isSeal ? 0.34 : 0.28,
				duration: 0.2,
				ease: "power2.out",
			});
		}
	}

	public triggerPress(actionId: string): void {
		const entry = this.entries.find((item) => item.action.id === actionId);
		if (!entry) return;
		const restZ = entry.baseZ + (this.hoveredId === actionId ? HOVER_Z_OFFSET : 0);
		gsap.killTweensOf(entry.group.position);
		gsap.timeline()
			.to(entry.group.position, {
				z: entry.baseZ + PRESS_Z_OFFSET,
				duration: 0.08,
				ease: "power2.in",
			})
			.to(entry.group.position, {
				z: restZ,
				duration: 0.18,
				ease: "back.out(2)",
			});
	}

	private createTrayTexture(): THREE.CanvasTexture {
		const canvas = document.createElement("canvas");
		canvas.width = 512;
		canvas.height = 1792;
		const ctx = canvas.getContext("2d")!;

		// Deep oiled-walnut/leather base with subtle warm center falloff.
		const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
		bg.addColorStop(0, "#1c241e");
		bg.addColorStop(0.5, "#111712");
		bg.addColorStop(1, "#0b100c");
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		// Subtle leather/wood grain lines.
		ctx.strokeStyle = "rgba(182, 148, 86, 0.045)";
		ctx.lineWidth = 2;
		for (let y = 18; y < canvas.height; y += 28) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.bezierCurveTo(170, y + 6, 340, y - 6, canvas.width, y + 2);
			ctx.stroke();
		}

		// Double gilded hairline frame.
		ctx.strokeStyle = "rgba(196, 162, 96, 0.42)";
		ctx.lineWidth = 3;
		drawRoundedRectPath(ctx, 18, 18, canvas.width - 36, canvas.height - 36, 22);
		ctx.stroke();

		ctx.strokeStyle = "rgba(196, 162, 96, 0.18)";
		ctx.lineWidth = 1.5;
		drawRoundedRectPath(ctx, 28, 28, canvas.width - 56, canvas.height - 56, 16);
		ctx.stroke();

		// Subtle bottom flourish.
		const cx = canvas.width / 2;
		ctx.strokeStyle = "rgba(196, 162, 96, 0.35)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(cx - 80, canvas.height - 56);
		ctx.lineTo(cx - 18, canvas.height - 56);
		ctx.moveTo(cx + 18, canvas.height - 56);
		ctx.lineTo(cx + 80, canvas.height - 56);
		ctx.stroke();
		ctx.fillStyle = "rgba(196, 162, 96, 0.5)";
		ctx.save();
		ctx.translate(cx, canvas.height - 56);
		ctx.rotate(Math.PI / 4);
		ctx.fillRect(-5, -5, 10, 10);
		ctx.restore();

		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = this.maxAnisotropy;
		return texture;
	}

	private createSealTexture(): THREE.CanvasTexture {
		const size = 512;
		const canvas = document.createElement("canvas");
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext("2d")!;
		const c = size / 2;

		const radial = ctx.createRadialGradient(c - 32, c - 36, 18, c, c, c);
		radial.addColorStop(0, "#6d552e");
		radial.addColorStop(0.55, "#3a2d19");
		radial.addColorStop(0.88, "#1f180e");
		radial.addColorStop(1, "#14100a");
		ctx.fillStyle = radial;
		ctx.fillRect(0, 0, size, size);

		// Concentric engraved brass rings.
		ctx.strokeStyle = "#dfc182";
		ctx.lineWidth = 7;
		ctx.beginPath();
		ctx.arc(c, c, c - 26, 0, Math.PI * 2);
		ctx.stroke();

		ctx.strokeStyle = "rgba(223, 193, 130, 0.55)";
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.arc(c, c, c - 46, 0, Math.PI * 2);
		ctx.stroke();

		// Four subtle cardinal ticks.
		for (let i = 0; i < 4; i += 1) {
			const angle = (i * Math.PI) / 2;
			ctx.save();
			ctx.translate(c + Math.cos(angle) * (c - 36), c + Math.sin(angle) * (c - 36));
			ctx.rotate(angle + Math.PI / 4);
			ctx.fillStyle = "#e3c88c";
			ctx.fillRect(-5, -5, 10, 10);
			ctx.restore();
		}

		// Embossed serif "E" crest.
		ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
		ctx.font = '700 220px "Palatino Linotype", "Book Antiqua", Georgia, serif';
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText("E", c + 3, c + 12);

		const letterGrad = ctx.createLinearGradient(0, 130, 0, 385);
		letterGrad.addColorStop(0, "#f5e4b8");
		letterGrad.addColorStop(0.55, "#d8b873");
		letterGrad.addColorStop(1, "#9f7f43");
		ctx.fillStyle = letterGrad;
		ctx.fillText("E", c, c + 8);

		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = this.maxAnisotropy;
		return texture;
	}

	private createPlaqueTexture(action: DeskToolAction): THREE.CanvasTexture {
		const width = 512;
		const height = Math.round((512 * PLAQUE_HEIGHT) / PLAQUE_WIDTH);
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext("2d")!;

		const isPrimary = action.variant === "primary";
		const isActive = Boolean(action.active);

		// Enamel/leather plate surface.
		const bg = ctx.createLinearGradient(0, 0, 0, height);
		if (isPrimary) {
			bg.addColorStop(0, "#6e5630");
			bg.addColorStop(0.5, "#4d3c21");
			bg.addColorStop(1, "#2f2514");
		} else if (isActive) {
			bg.addColorStop(0, "#3b3523");
			bg.addColorStop(0.5, "#26281c");
			bg.addColorStop(1, "#181d15");
		} else {
			bg.addColorStop(0, "#243026");
			bg.addColorStop(0.55, "#18211a");
			bg.addColorStop(1, "#111712");
		}
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, width, height);

		// Soft overhead spotlight sheen across top center.
		const sheen = ctx.createRadialGradient(width / 2, height * 0.2, 20, width / 2, height * 0.3, width * 0.6);
		sheen.addColorStop(0, isPrimary ? "rgba(255, 228, 162, 0.24)" : "rgba(222, 194, 128, 0.14)");
		sheen.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.fillStyle = sheen;
		ctx.fillRect(0, 0, width, height);

		// Outer & inner hairline gilded frames.
		ctx.strokeStyle = isPrimary ? "#e2c37c" : isActive ? "#cfa964" : "rgba(202, 170, 104, 0.62)";
		ctx.lineWidth = isPrimary || isActive ? 5 : 4;
		drawRoundedRectPath(ctx, 16, 16, width - 32, height - 32, 18);
		ctx.stroke();

		ctx.strokeStyle = isPrimary ? "rgba(246, 228, 182, 0.35)" : "rgba(204, 173, 109, 0.24)";
		ctx.lineWidth = 2;
		drawRoundedRectPath(ctx, 27, 27, width - 54, height - 54, 12);
		ctx.stroke();

		// Corner brass diamond pips.
		const pipColor = isPrimary ? "#f1dc9f" : isActive ? "#d9b672" : "#b89657";
		ctx.fillStyle = pipColor;
		for (const [px, py] of [
			[38, 38],
			[width - 38, 38],
			[38, height - 38],
			[width - 38, height - 38],
		]) {
			ctx.save();
			ctx.translate(px, py);
			ctx.rotate(Math.PI / 4);
			ctx.fillRect(-5, -5, 10, 10);
			ctx.restore();
		}

		// Engraved vector icon centered above text.
		const iconCenterY = action.sublabel ? 120 : 142;
		ctx.save();
		ctx.translate(width / 2, iconCenterY);
		ctx.scale(3.6, 3.6);
		ctx.translate(-12, -12);
		ctx.strokeStyle = isPrimary ? "#f7e7bc" : isActive ? "#ebd091" : "#dcc289";
		ctx.lineWidth = 1.65;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		strokeIcon(ctx, action.icon);
		ctx.restore();

		// Crisp uppercase serif title.
		const titleY = action.sublabel ? 228 : 254;
		ctx.font = '700 40px Georgia, "Palatino Linotype", serif';
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
		drawSpacedText(ctx, action.label.toUpperCase(), width / 2 + 2, titleY + 3, 4);
		ctx.fillStyle = isPrimary ? "#faf0d2" : "#eedcb1";
		drawSpacedText(ctx, action.label.toUpperCase(), width / 2, titleY, 4);

		// Optional subtle serif sublabel.
		if (action.sublabel) {
			ctx.font = 'italic 30px Georgia, "Palatino Linotype", serif';
			ctx.fillStyle = isPrimary ? "rgba(250, 236, 198, 0.94)" : "rgba(222, 204, 162, 0.94)";
			ctx.fillText(action.sublabel, width / 2, 286);
		}

		// Small active diamond indicator along the top inner border.
		if (isActive) {
			ctx.fillStyle = "#ecd08d";
			ctx.save();
			ctx.translate(width / 2, 27);
			ctx.rotate(Math.PI / 4);
			ctx.fillRect(-7, -7, 14, 14);
			ctx.restore();
		}

		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = this.maxAnisotropy;
		return texture;
	}

	private normalizeShapeUVs(geometry: THREE.ShapeGeometry, width: number, height: number): void {
		const pos = geometry.attributes.position;
		const uv = geometry.attributes.uv;
		for (let i = 0; i < pos.count; i += 1) {
			const x = pos.getX(i);
			const y = pos.getY(i);
			uv.setXY(i, (x + width / 2) / width, (y + height / 2) / height);
		}
		uv.needsUpdate = true;
	}

	private normalizeExtrudeTopUVs(geometry: THREE.ExtrudeGeometry, width: number, height: number): void {
		const pos = geometry.attributes.position;
		const uv = geometry.attributes.uv;
		for (let i = 0; i < pos.count; i += 1) {
			const x = pos.getX(i);
			const y = pos.getY(i);
			uv.setXY(i, (x + width / 2) / width, (y + height / 2) / height);
		}
		uv.needsUpdate = true;
	}

	private clearEntries(): void {
		for (const entry of this.entries) {
			gsap.killTweensOf(entry.group.position);
			gsap.killTweensOf(entry.group.scale);
			gsap.killTweensOf(entry.bodyMaterial);
			gsap.killTweensOf(entry.faceMaterial);
			entry.group.traverse((object) => {
				if (object instanceof THREE.Mesh) {
					object.geometry.dispose();
				}
			});
			entry.bodyMaterial.dispose();
			entry.faceMaterial.dispose();
			entry.faceTexture.dispose();
			this.itemsGroup.remove(entry.group);
		}
		this.entries = [];
	}

	public dispose(): void {
		this.clearEntries();
		this.trayGeometries.forEach((geometry) => geometry.dispose());
		this.trayMaterials.forEach((material) => material.dispose());
		this.trayTextures.forEach((texture) => texture.dispose());
		this.group.removeFromParent();
	}
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
	const x = -width / 2;
	const y = -height / 2;
	const shape = new THREE.Shape();
	shape.moveTo(x + radius, y);
	shape.lineTo(x + width - radius, y);
	shape.quadraticCurveTo(x + width, y, x + width, y + radius);
	shape.lineTo(x + width, y + height - radius);
	shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
	shape.lineTo(x + radius, y + height);
	shape.quadraticCurveTo(x, y + height, x, y + height - radius);
	shape.lineTo(x, y + radius);
	shape.quadraticCurveTo(x, y, x + radius, y);
	return shape;
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

function drawSpacedText(ctx: CanvasRenderingContext2D, text: string, centerX: number, y: number, spacing: number): void {
	const chars = Array.from(text);
	const widths = chars.map((ch) => ctx.measureText(ch).width);
	const totalWidth = widths.reduce((sum, w) => sum + w, 0) + spacing * Math.max(0, chars.length - 1);
	let cursorX = centerX - totalWidth / 2;
	ctx.textAlign = "left";
	chars.forEach((ch, idx) => {
		ctx.fillText(ch, cursorX, y);
		cursorX += widths[idx] + spacing;
	});
	ctx.textAlign = "center";
}

function strokeIcon(ctx: CanvasRenderingContext2D, icon: DeskToolIcon): void {
	const drawLine = (x1: number, y1: number, x2: number, y2: number) => {
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	};
	switch (icon) {
		case "archive":
			ctx.strokeRect(3, 4, 18, 4);
			ctx.beginPath();
			ctx.moveTo(5, 8);
			ctx.lineTo(5, 20);
			ctx.lineTo(19, 20);
			ctx.lineTo(19, 8);
			ctx.stroke();
			drawLine(10, 12.5, 14, 12.5);
			break;
		case "border":
		case "edit":
			drawLine(12, 20, 21, 20);
			ctx.beginPath();
			ctx.moveTo(16.5, 3.5);
			ctx.quadraticCurveTo(18.5, 2.5, 20, 4);
			ctx.quadraticCurveTo(21.5, 5.5, 20.5, 7.5);
			ctx.lineTo(8, 19);
			ctx.lineTo(4, 20);
			ctx.lineTo(5, 16);
			ctx.closePath();
			ctx.stroke();
			break;
		case "index":
		case "chronicle":
			ctx.beginPath();
			ctx.moveTo(4, 5.5);
			ctx.quadraticCurveTo(4, 3, 6.5, 3);
			ctx.lineTo(20, 3);
			ctx.lineTo(20, 20);
			ctx.lineTo(6.5, 20);
			ctx.quadraticCurveTo(4, 20, 4, 17.5);
			ctx.closePath();
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(4, 17.5);
			ctx.quadraticCurveTo(4, 15, 6.5, 15);
			ctx.lineTo(20, 15);
			ctx.stroke();
			drawLine(8, 7.5, 16, 7.5);
			drawLine(8, 11, 14, 11);
			break;
		case "map":
		case "atlas":
			ctx.beginPath();
			ctx.arc(12, 12, 9, 0, Math.PI * 2);
			ctx.stroke();
			drawLine(3, 12, 21, 12);
			ctx.beginPath();
			ctx.ellipse(12, 12, 4.2, 9, 0, 0, Math.PI * 2);
			ctx.stroke();
			break;
		case "plus":
			drawLine(12, 5, 12, 19);
			drawLine(5, 12, 19, 12);
			break;
		case "identity":
			ctx.beginPath();
			ctx.moveTo(6, 4.5);
			ctx.quadraticCurveTo(6, 3, 7.5, 3);
			ctx.lineTo(16.5, 3);
			ctx.quadraticCurveTo(18, 3, 18, 4.5);
			ctx.lineTo(18, 21);
			ctx.lineTo(12, 17);
			ctx.lineTo(6, 21);
			ctx.closePath();
			ctx.stroke();
			break;
		case "cover":
			ctx.beginPath();
			ctx.arc(12, 12, 9, 0, Math.PI * 2);
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(12, 12, 4, 0, Math.PI * 2);
			ctx.stroke();
			break;
	}
}
