import { ReactNode } from "react";
import { TouchableHighlight, View } from "react-native";

interface StyledButtonProps {
  className: string;
  onClick: () => void;
  children: ReactNode;
}

export const StyledButton = ({
  className,
  onClick,
  children,
}: StyledButtonProps) => {
  return (
    <TouchableHighlight onPress={onClick}>
      <View className={className}>{children}</View>
    </TouchableHighlight>
  );
};
