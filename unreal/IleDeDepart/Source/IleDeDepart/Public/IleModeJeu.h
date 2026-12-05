// ============================================================
//  Mode de jeu : crée l'île (monde + dessin), l'ambiance (soleil bas
//  orangé, ciel, brume de cendres) et les zombies, puis place le joueur.
//  La carte est vide (/Engine/Maps/Entry) : tout vient d'ici.
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "IleMonde.h"
#include "IleModeJeu.generated.h"

class AIleTerrain;

UCLASS()
class ILEDEDEPART_API AIleModeJeu : public AGameModeBase
{
	GENERATED_BODY()

public:
	AIleModeJeu();

	virtual void RestartPlayer(AController* NewPlayer) override;
	virtual void StartPlay() override;

	static constexpr int32 NombreZombies = 50;      // ZOMBIE.count
	static constexpr int32 RayonDepart = 6;         // CONFIG.BASE_CLEAR_RADIUS

private:
	void CreerIle();
	void CreerAmbiance();
	void CreerZombies();

	TSharedPtr<FIleMonde> Monde;
	UPROPERTY()
	TObjectPtr<AIleTerrain> Terrain;
	FIntPoint CaseDepart = FIntPoint(80, 60);
};
