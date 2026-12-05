#include "IleHUD.h"
#include "IleJoueur.h"
#include "IleMonde.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"

void AIleHUD::Panneau(float X, float Y, float L, float H)
{
	DrawRect(FLinearColor(0.08f, 0.09f, 0.12f, 0.78f), X, Y, L, H);
}

void AIleHUD::Texte(const FString& T, float X, float Y, const FLinearColor& Couleur, float Echelle)
{
	DrawText(T, FLinearColor(0, 0, 0, 0.8f), X + 1.5f, Y + 1.5f, GEngine->GetMediumFont(), Echelle);   // ombre
	DrawText(T, Couleur, X, Y, GEngine->GetMediumFont(), Echelle);
}

void AIleHUD::DrawHUD()
{
	Super::DrawHUD();
	const AIleJoueur* J = Cast<AIleJoueur>(GetOwningPawn());
	if (!J || !Canvas) return;
	const float Lw = Canvas->ClipX, Lh = Canvas->ClipY;

	// Ressources (en haut à gauche, comme le jeu JS)
	static const TCHAR* Ordre[] = { TEXT("wood"), TEXT("scrap"), TEXT("stone"), TEXT("copper"), TEXT("metal"),
		TEXT("leaves"), TEXT("silver"), TEXT("gold") };
	Panneau(12, 12, 230, 26.f * UE_ARRAY_COUNT(Ordre) + 16);
	float Y = 20;
	for (const TCHAR* Cle : Ordre)
	{
		const int32* N = J->Ressources.Find(Cle);
		const FLinearColor C = N && *N > 0 ? FLinearColor::White : FLinearColor(1, 1, 1, 0.45f);
		Texte(FString::Printf(TEXT("%s  %d"), *NomRessource(Cle).ToString(), N ? *N : 0), 24, Y, C);
		Y += 26;
	}

	// Santé (en bas à gauche)
	const float Bx = 12, By = Lh - 70, Bl = 300;
	Panneau(Bx, By, Bl, 58);
	Texte(TEXT("Santé"), Bx + 12, By + 6, FLinearColor(1.f, 0.55f, 0.55f));
	Texte(FString::Printf(TEXT("%d / %d"), J->Pv, J->PvMax), Bx + Bl - 110, By + 6);
	const float K = FMath::Clamp(static_cast<float>(J->Pv) / J->PvMax, 0.f, 1.f);
	DrawRect(FLinearColor(0.25f, 0.25f, 0.28f), Bx + 12, By + 36, Bl - 24, 10);
	DrawRect(FLinearColor::LerpUsingHSV(FLinearColor(0.85f, 0.2f, 0.15f), FLinearColor(0.45f, 0.75f, 0.2f), K), Bx + 12, By + 36, (Bl - 24) * K, 10);

	// Action de E (en bas au centre)
	if (!J->Invite.IsEmpty())
	{
		float Tl, Th;
		GetTextSize(J->Invite, Tl, Th, GEngine->GetMediumFont());
		Panneau((Lw - Tl) / 2 - 16, Lh - 120, Tl + 32, Th + 16);
		Texte(J->Invite, (Lw - Tl) / 2, Lh - 112, FLinearColor(1.f, 0.62f, 0.55f));
	}

	// Message (au centre)
	if (J->MessageT > 0 && !J->Message.IsEmpty())
	{
		float Tl, Th;
		GetTextSize(J->Message, Tl, Th, GEngine->GetMediumFont(), 1.2f);
		const float A = FMath::Clamp(J->MessageT, 0.f, 1.f);
		Texte(J->Message, (Lw - Tl) / 2, Lh * 0.3f, FLinearColor(1.f, 0.93f, 0.75f, A), 1.2f);
	}
}
