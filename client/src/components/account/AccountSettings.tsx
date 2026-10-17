import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, KeyRound, Save, UserRound } from "lucide-react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { notify } from "../ui/toast";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { FieldError, Input } from "../ui/input";
import { api } from "../../services/api";
import { deleteAccountSchema, profileSchema, type DeleteAccountInput, type ProfileInput } from "../../utils/schemas";

export function AccountSettings({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const profileForm = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { email, currentPassword: "", newPassword: "" },
  });
  const deleteForm = useForm<DeleteAccountInput>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { password: "", confirmation: "" },
  });
  const updateProfile = useMutation({
    mutationFn: (values: ProfileInput) => api<{ authenticated: true; email: string }>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify({
        email: values.email,
        currentPassword: values.currentPassword,
        ...(values.newPassword ? { newPassword: values.newPassword } : {}),
      }),
    }),
    onSuccess: async (user) => {
      profileForm.reset({ email: user.email, currentPassword: "", newPassword: "" });
      queryClient.setQueryData(["auth"], user);
      notify("Your profile was updated. Other signed-in sessions have been invalidated.", "success");
    },
    onError: (error) => notify(error.message, "error"),
  });
  const deleteAccount = useMutation({
    mutationFn: (values: DeleteAccountInput) => api<void>("/auth/account", {
      method: "DELETE",
      body: JSON.stringify(values),
    }),
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(["auth"], { authenticated: false });
      notify("Your account and saved reports have been deleted.", "success");
      navigate("/", { replace: true });
    },
    onError: (error) => notify(error.message, "error"),
  });

  return (
    <div className="account-settings">
      <Card className="account-settings-card">
        <div className="account-settings-heading"><span className="account-settings-icon"><UserRound size={17} /></span><div><h2>Profile settings</h2><p>Update your email or change your password.</p></div></div>
        <form className="account-settings-form" onSubmit={profileForm.handleSubmit((values) => updateProfile.mutate(values))} noValidate>
          <div>
            <label htmlFor="profile-email">Email address</label>
            <Input id="profile-email" type="email" autoComplete="email" {...profileForm.register("email")} />
            <FieldError>{profileForm.formState.errors.email?.message}</FieldError>
          </div>
          <div>
            <label htmlFor="profile-current-password">Current password</label>
            <Input id="profile-current-password" type="password" autoComplete="current-password" {...profileForm.register("currentPassword")} />
            <FieldError>{profileForm.formState.errors.currentPassword?.message}</FieldError>
          </div>
          <div>
            <label htmlFor="profile-new-password">New password <span>(optional)</span></label>
            <Input id="profile-new-password" type="password" autoComplete="new-password" placeholder="Leave blank to keep your password" {...profileForm.register("newPassword")} />
            <FieldError>{profileForm.formState.errors.newPassword?.message}</FieldError>
          </div>
          <Button type="submit" disabled={updateProfile.isPending}><Save size={15} />{updateProfile.isPending ? "Saving…" : "Save profile"}</Button>
        </form>
      </Card>
      <Card className="account-settings-card account-delete-card">
        <div className="account-settings-heading"><span className="account-settings-icon danger"><AlertTriangle size={17} /></span><div><h2>Delete account</h2><p>Deletion permanently removes your account and saved reports.</p></div></div>
        <form className="account-settings-form" onSubmit={deleteForm.handleSubmit((values) => deleteAccount.mutate(values))} noValidate>
          <div>
            <label htmlFor="delete-password">Current password</label>
            <Input id="delete-password" type="password" autoComplete="current-password" {...deleteForm.register("password")} />
            <FieldError>{deleteForm.formState.errors.password?.message}</FieldError>
          </div>
          <div>
            <label htmlFor="delete-confirmation">Type <strong>DELETE</strong> to confirm</label>
            <Input id="delete-confirmation" autoComplete="off" {...deleteForm.register("confirmation")} />
            <FieldError>{deleteForm.formState.errors.confirmation?.message}</FieldError>
          </div>
          <Button className="danger-button" type="submit" disabled={deleteAccount.isPending}><KeyRound size={15} />{deleteAccount.isPending ? "Deleting…" : "Delete account permanently"}</Button>
        </form>
      </Card>
    </div>
  );
}
