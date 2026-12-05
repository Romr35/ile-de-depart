// ============================================================
//  Affichage à l'écran (provisoire, dessiné au Canvas) : santé,
//  ressources, action de E et messages. À refaire en UMG plus tard.
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "IleHUD.generated.h"

UCLASS()
class ILEDEDEPART_API AIleHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;

private:
	void Panneau(float X, float Y, float L, float H);
	void Texte(const FString& T, float X, float Y, const FLinearColor& Couleur = FLinearColor::White, float Echelle = 1.f);
};
