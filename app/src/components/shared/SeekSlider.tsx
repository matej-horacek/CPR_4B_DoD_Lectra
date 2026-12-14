
import { useRef, useState } from "react";
import { type GestureResponderEvent, Platform, type StyleProp, View, type ViewStyle } from "react-native";

const ACCENT = "#c5c4ff";
const THUMB = 12;
const STEP = 0.05;

const WEB_STYLE = Platform.select<StyleProp<ViewStyle>>({
	web: {cursor: "pointer", userSelect: "none", outlineWidth: 0, touchAction: "none"} as ViewStyle,
});

const clamp = (value: number) => Math.min(1, Math.max(0, value));

interface SeekSliderProps {
	value: number;
	disabled?: boolean;
	valueText?: string;
	onSeek: (ratio: number) => void;
	/** Called with the position under the finger while dragging, or null when the drag ends. */
	onScrub?: (ratio: number | null) => void;
}

export function SeekSlider({value, disabled, valueText, onSeek, onScrub}: SeekSliderProps) {
	const [width, setWidth] = useState(0);
	const [drag, setDrag] = useState<number | null>(null);
	const dragRef = useRef<number | null>(null);
	const grant = useRef({x: 0, pageX: 0});

	const ratioAt = (x: number) => (width > 0 ? clamp(x / width) : 0);
	const moveTo = (ratio: number | null) => {
		dragRef.current = ratio;
		setDrag(ratio);
		onScrub?.(ratio);
	};

	const shown = clamp(drag ?? value);

	return (
		<View
			accessible
			accessibilityRole="adjustable"
			accessibilityLabel="Seek"
			accessibilityState={{disabled}}
			accessibilityValue={{min: 0, max: 100, now: Math.round(shown * 100), text: valueText}}
			accessibilityActions={[{name: "increment"}, {name: "decrement"}]}
			onAccessibilityAction={(event) => {
				if (disabled) return;
				onSeek(clamp(value + (event.nativeEvent.actionName === "increment" ? STEP : -STEP)));
			}}
			onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
			onStartShouldSetResponder={() => !disabled}
			onMoveShouldSetResponder={() => !disabled}
			onResponderTerminationRequest={() => false}
			onResponderGrant={(event: GestureResponderEvent) => {
				// Children ignore touches, so locationX is measured from the track's left edge.
				grant.current = {x: event.nativeEvent.locationX, pageX: event.nativeEvent.pageX};
				moveTo(ratioAt(event.nativeEvent.locationX));
			}}
			onResponderMove={(event: GestureResponderEvent) => {
				moveTo(ratioAt(grant.current.x + event.nativeEvent.pageX - grant.current.pageX));
			}}
			onResponderRelease={() => {
				const ratio = dragRef.current;
				moveTo(null);
				if (ratio != null) onSeek(ratio);
			}}
			onResponderTerminate={() => moveTo(null)}
			className="h-[18px] justify-center"
			style={WEB_STYLE}
		>
			<View
				pointerEvents="none"
				className="h-[3px] overflow-hidden rounded-full bg-[#303136]"
			>
				<View
					className="h-full rounded-full"
					style={{width: `${shown * 100}%`, backgroundColor: ACCENT}}
				/>
			</View>
			<View
				pointerEvents="none"
				className="absolute rounded-full"
				style={{
					width: THUMB,
					height: THUMB,
					left: Math.min(Math.max(0, width - THUMB), Math.max(0, shown * width - THUMB / 2)),
					backgroundColor: drag != null ? "#ffffff" : ACCENT,
					opacity: disabled ? 0 : 1,
				}}
			/>
		</View>
	);
}
