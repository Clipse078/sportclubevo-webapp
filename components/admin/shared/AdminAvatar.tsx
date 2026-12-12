import { PersonAvatar } from "@/components/shared/PersonAvatar";
type AdminAvatarProps = {
  name: string;
  imageSrc?: string | null;
  size?: "sm" | "md" | "lg";
};

export default function AdminAvatar({
  name,
  imageSrc,
  size = "md",
}: AdminAvatarProps) {
  return <PersonAvatar name={name} imageUrl={imageSrc} size={size === "sm" ? 44 : size === "lg" ? 64 : 56} />;
}
