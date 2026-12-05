// ============================================================
//  Le joueur : soldat Hunyuan, caméra de 3e personne (comme le jeu JS),
//  récolte et coups de hache avec E, santé et ressources.
//  Les touches sont créées en C++ (pas d'asset binaire à partager).
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "IleHumain.h"
#include "IleJoueur.generated.h"

class USpringArmComponent;
class UCameraComponent;
class UInputAction;
class UInputMappingContext;
class AIleTerrain;
class AIleZombie;
struct FInputActionValue;

UCLASS()
class ILEDEDEPART_API AIleJoueur : public AIleHumain
{
	GENERATED_BODY()

public:
	AIleJoueur();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;

	// Santé (HEALTH.max du jeu JS)
	int32 Pv = 1000;
	int32 PvMax = 1000;
	void Blesser(int32 Degats);

	// Ressources ramassées (clés du jeu JS : wood, scrap, stone...)
	TMap<FString, int32> Ressources;
	void Gagner(const FString& Cle, int32 N);

	// Ce que E ferait maintenant (affiché par le HUD), vide si rien
	FString Invite;
	// Message temporaire au centre de l'écran
	FString Message;
	float MessageT = 0.f;
	void Dire(const FString& Texte, float Duree = 3.f);

	FVector PointDeDepart = FVector::ZeroVector;

protected:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USpringArmComponent> Bras;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UCameraComponent> Camera;

	UPROPERTY()
	TObjectPtr<UInputMappingContext> Touches;
	UPROPERTY()
	TObjectPtr<UInputAction> ActionBouger;
	UPROPERTY()
	TObjectPtr<UInputAction> ActionRegarder;
	UPROPERTY()
	TObjectPtr<UInputAction> ActionZoom;
	UPROPERTY()
	TObjectPtr<UInputAction> ActionFrapper;

private:
	void Bouger(const FInputActionValue& Valeur);
	void Regarder(const FInputActionValue& Valeur);
	void Zoomer(const FInputActionValue& Valeur);
	void Frapper(const FInputActionValue& Valeur);

	AIleTerrain* Terrain() const;
	void ChercherCible();

	// Cible de E : un zombie, sinon un objet (case)
	TWeakObjectPtr<AIleZombie> ZombieCible;
	FIntPoint CaseCible = FIntPoint(-1, -1);

	float Recharge = 0.f;     // secondes avant le prochain coup
	float CoupT = 0.f;        // animation du coup (0,2 -> 0)
};
